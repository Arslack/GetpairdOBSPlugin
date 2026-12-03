// WebSocket protocol with the server, plugin side (docs/PROTOCOL.md §3).
#pragma once

#include "settings.hpp"

#include <map>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace texte_distant {

/** Must match `PROTOCOL_VERSION` of the server (packages/shared). */
constexpr int kProtocolVersion = 1;

/** One field of the station, for the field list of a source. */
struct CatalogEntry {
	std::string id;
	std::string label;
	/** Slot of the field (`A`, `B`…), empty for the tournament and round fields. */
	std::string slotId;
};

/** A message of the server, reduced to what the plugin uses. */
struct ServerMessage {
	enum class Type { Welcome, Snapshot, Values, Catalog, Ping, Pong, Error, Other, Invalid };

	Type type = Type::Invalid;
	/** `welcome` */
	std::string serverVersion;
	int protocolVersion = 0;
	/** `snapshot`, `values`: text of each field. */
	std::map<std::string, std::string> values;
	/** `catalog` */
	std::vector<CatalogEntry> catalog;
	/** `error` */
	std::string errorCode;
	std::string errorMessage;
};

/** First message: the station, its token, every field, labels in `language` (`fr`, `en`). */
std::string helloMessage(const ConnectionSettings &settings, const std::string &language);

std::string pongMessage();

/** Never throws: anything unexpected gives `Type::Invalid`. */
ServerMessage parseServerMessage(std::string_view text);

/**
 * Errors after which reconnecting cannot help (wrong token, new token, other protocol
 * version): the user must act. Also true for their WebSocket close codes (4401, 4409, 4426).
 */
bool isFinalError(std::string_view code);
bool isFinalCloseCode(int code);

/** Language of the field labels for an OBS locale (`fr-FR` → `fr`, anything else → `en`). */
std::string languageForLocale(std::string_view locale);

} // namespace texte_distant
