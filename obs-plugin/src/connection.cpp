#include "connection.hpp"

#include "core/protocol.hpp"

#include <ixwebsocket/IXWebSocket.h>
#include <obs-module.h>
#include <plugin-support.h>

namespace texte_distant {

namespace {

constexpr uint32_t kMinRetryMs = 1000;
constexpr uint32_t kMaxRetryMs = 10000;

} // namespace

Connection &Connection::instance()
{
	static Connection connection;
	return connection;
}

void Connection::configure(const ConnectionSettings &settings, const std::string &language)
{
	{
		std::lock_guard lock(mutex_);
		if (socket_ && settings == settings_ && language == language_)
			return;
	}
	stop();
	const bool otherStation = trim(settings.stationId) != trim(settings_.stationId) ||
				  normalizeServerUrl(settings.serverUrl) != normalizeServerUrl(settings_.serverUrl);
	{
		std::lock_guard lock(mutex_);
		settings_ = settings;
		language_ = language;
	}
	// Values of another station must not stay on screen; a new token keeps them.
	if (otherStation)
		store_.clear();
	start();
}

void Connection::reconnect()
{
	stop();
	start();
}

void Connection::stop()
{
	std::unique_ptr<ix::WebSocket> socket;
	{
		std::lock_guard lock(mutex_);
		socket = std::move(socket_);
	}
	// Waits for the network thread: never called from it.
	if (socket)
		socket->stop();
}

void Connection::start()
{
	ConnectionSettings settings;
	{
		std::lock_guard lock(mutex_);
		settings = settings_;
	}
	const auto url = websocketUrl(settings.serverUrl);
	if (!isComplete(settings) || !url) {
		setStatus(ConnectionStatus::State::NotConfigured);
		return;
	}
	auto socket = std::make_unique<ix::WebSocket>();
	socket->setUrl(*url);
	socket->setPingInterval(0); // the server sends its own pings
	socket->enableAutomaticReconnection();
	socket->setMinWaitBetweenReconnectionRetries(kMinRetryMs);
	socket->setMaxWaitBetweenReconnectionRetries(kMaxRetryMs);
	socket->setOnMessageCallback([this](const ix::WebSocketMessagePtr &message) {
		// Nothing may escape to IXWebSocket's thread: OBS must never crash because of the network.
		try {
			switch (message->type) {
			case ix::WebSocketMessageType::Open:
				onOpen();
				break;
			case ix::WebSocketMessageType::Message:
				onText(message->str);
				break;
			case ix::WebSocketMessageType::Close:
				onClose(message->closeInfo.code, message->closeInfo.reason);
				break;
			case ix::WebSocketMessageType::Error:
				setStatus(ConnectionStatus::State::Disconnected, message->errorInfo.reason);
				break;
			default:
				break;
			}
		} catch (const std::exception &error) {
			obs_log(LOG_WARNING, "message ignored: %s", error.what());
		} catch (...) {
			obs_log(LOG_WARNING, "message ignored");
		}
	});
	setStatus(ConnectionStatus::State::Connecting);
	obs_log(LOG_INFO, "connecting to %s (station %s)", url->c_str(), trim(settings.stationId).c_str());
	// Kept before starting: the network thread sends the hello through `socket_`.
	ix::WebSocket *started = socket.get();
	{
		std::lock_guard lock(mutex_);
		socket_ = std::move(socket);
	}
	started->start();
}

ConnectionStatus Connection::status() const
{
	std::lock_guard lock(mutex_);
	return status_;
}

void Connection::setOnRejected(std::function<void(const ConnectionStatus &)> callback)
{
	std::lock_guard lock(mutex_);
	onRejected_ = std::move(callback);
}

void Connection::setStatus(ConnectionStatus::State state, std::string detail, std::string errorCode)
{
	std::function<void(const ConnectionStatus &)> onRejected;
	ConnectionStatus status;
	{
		std::lock_guard lock(mutex_);
		// A refusal stays shown until new settings: the close that follows it does not hide it.
		if (status_.state == ConnectionStatus::State::Rejected &&
		    (state == ConnectionStatus::State::Disconnected || state == ConnectionStatus::State::Rejected))
			return;
		const bool newlyRejected = state == ConnectionStatus::State::Rejected &&
					   status_.state != ConnectionStatus::State::Rejected;
		status_.state = state;
		status_.detail = std::move(detail);
		status_.errorCode = std::move(errorCode);
		if (state != ConnectionStatus::State::Connected)
			status_.serverVersion.clear();
		status = status_;
		if (newlyRejected)
			onRejected = onRejected_;
	}
	if (onRejected)
		onRejected(status);
}

void Connection::onOpen()
{
	std::lock_guard lock(mutex_);
	if (socket_)
		socket_->sendText(helloMessage(settings_, language_));
}

void Connection::onText(const std::string &text)
{
	const ServerMessage message = parseServerMessage(text);
	switch (message.type) {
	case ServerMessage::Type::Welcome:
		setStatus(ConnectionStatus::State::Connected);
		{
			std::lock_guard lock(mutex_);
			status_.serverVersion = message.serverVersion;
		}
		obs_log(LOG_INFO, "connected to server %s", message.serverVersion.c_str());
		break;
	case ServerMessage::Type::Snapshot:
		store_.replaceValues(message.values);
		break;
	case ServerMessage::Type::Values:
		store_.mergeValues(message.values);
		break;
	case ServerMessage::Type::Catalog:
		store_.setCatalog(message.catalog);
		break;
	case ServerMessage::Type::Ping: {
		std::lock_guard lock(mutex_);
		if (socket_)
			socket_->sendText(pongMessage());
		break;
	}
	case ServerMessage::Type::Error:
		obs_log(LOG_WARNING, "server error %s: %s", message.errorCode.c_str(), message.errorMessage.c_str());
		if (isFinalError(message.errorCode)) {
			{
				std::lock_guard lock(mutex_);
				if (socket_)
					socket_->disableAutomaticReconnection();
			}
			setStatus(ConnectionStatus::State::Rejected, message.errorMessage, message.errorCode);
		} else {
			setStatus(ConnectionStatus::State::Disconnected, message.errorMessage, message.errorCode);
		}
		break;
	default:
		break;
	}
}

void Connection::onClose(int code, const std::string &reason)
{
	if (isFinalCloseCode(code)) {
		{
			std::lock_guard lock(mutex_);
			if (socket_)
				socket_->disableAutomaticReconnection();
		}
		setStatus(ConnectionStatus::State::Rejected, reason, reason);
		return;
	}
	setStatus(ConnectionStatus::State::Disconnected, reason);
}

} // namespace texte_distant
