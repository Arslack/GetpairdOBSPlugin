// Connection settings of the plugin and the addresses derived from them.
#pragma once

#include <optional>
#include <string>

namespace texte_distant {

/** Global settings (menu Tools → Texte distant…): which server and which station. */
struct ConnectionSettings {
	/** Address of the server as shown in the dock, e.g. `http://192.168.1.20:8787`. */
	std::string serverUrl;
	std::string stationId;
	std::string token;

	bool operator==(const ConnectionSettings &other) const
	{
		return serverUrl == other.serverUrl && stationId == other.stationId && token == other.token;
	}
	bool operator!=(const ConnectionSettings &other) const { return !(*this == other); }
};

/** The three values are given (after trimming). */
bool isComplete(const ConnectionSettings &settings);

/** Address without spaces, without a trailing slash nor `/dock`, with `http://` if missing. */
std::optional<std::string> normalizeServerUrl(const std::string &serverUrl);

/** WebSocket address of the server: `ws://host:port/ws` (`wss://` for `https://`). */
std::optional<std::string> websocketUrl(const std::string &serverUrl);

/** Address of the web dock: `http://host:port/dock/`. */
std::optional<std::string> dockUrl(const std::string &serverUrl);

std::string trim(const std::string &text);

} // namespace texte_distant
