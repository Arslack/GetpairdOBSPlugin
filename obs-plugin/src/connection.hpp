// The one WebSocket connection of this OBS to the server (PLAN.md §16).
#pragma once

#include "core/field-store.hpp"
#include "core/settings.hpp"

#include <functional>
#include <memory>
#include <mutex>
#include <string>

namespace ix {
class WebSocket;
}

namespace texte_distant {

struct ConnectionStatus {
	enum class State {
		/** Server, station or token missing. */
		NotConfigured,
		Connecting,
		Connected,
		/** Lost or refused by the network: retried by itself (1 s, then up to 10 s). */
		Disconnected,
		/** Refused by the server (token, protocol version): waits for new settings. */
		Rejected,
	};

	State state = State::NotConfigured;
	/** Reason given by the server or the network, in its language. */
	std::string detail;
	/** Error code (`AUTH_FAILED`…) or close code of a refusal, empty otherwise. */
	std::string errorCode;
	std::string serverVersion;
};

/**
 * Shared by every "Texte distant" source: one network thread (IXWebSocket) receives the values
 * and keeps them in the `FieldStore`; the sources read them on the graphics thread. Reconnects by
 * itself, except after a refusal that needs the user (wrong or new token, other protocol version).
 * Values stay as they were while disconnected.
 */
class Connection {
public:
	static Connection &instance();

	/** New settings: reconnects if they changed or after a refusal. `language`: labels of the field list. */
	void configure(const ConnectionSettings &settings, const std::string &language);
	/** Closes the connection (end of OBS). Never called from the network thread. */
	void stop();

	FieldStore &store() { return store_; }
	ConnectionStatus status() const;

	/** Called on the network thread at each change of the status (a refusal only once). */
	void setOnStatusChanged(std::function<void(const ConnectionStatus &)> callback);

private:
	Connection() = default;
	void start();
	void setStatus(ConnectionStatus status);
	/** Refused for good: no more attempts until new settings. */
	void reject(std::string detail, std::string errorCode);
	void send(const std::string &text);
	void onOpen();
	void onText(const std::string &text);
	void onClose(int code, const std::string &reason);

	mutable std::mutex mutex_;
	ConnectionSettings settings_;
	std::string language_ = "en";
	ConnectionStatus status_;
	std::function<void(const ConnectionStatus &)> onStatusChanged_;
	std::unique_ptr<ix::WebSocket> socket_;
	FieldStore store_;
};

} // namespace texte_distant
