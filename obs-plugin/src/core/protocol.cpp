#include "protocol.hpp"

#include <nlohmann/json.hpp>

namespace texte_distant {

using json = nlohmann::json;

namespace {

/** Final refusals of the server: error code and the close code that follows it. */
struct Refusal {
	std::string_view code;
	int closeCode;
};
constexpr Refusal kRefusals[] = {{"AUTH_FAILED", 4401}, {"TOKEN_CHANGED", 4409}, {"PROTOCOL_VERSION", 4426}};

std::string stringOr(const json &object, const char *key, std::string fallback = {})
{
	const auto it = object.find(key);
	return it != object.end() && it->is_string() ? it->get<std::string>() : fallback;
}

/** `{ "<field>": { "text": "…", … } }` → `{ "<field>": "…" }`. */
std::map<std::string, std::string> readValues(const json &message)
{
	std::map<std::string, std::string> values;
	const auto it = message.find("values");
	if (it == message.end() || !it->is_object())
		return values;
	for (const auto &[id, value] : it->items()) {
		if (value.is_object())
			values[id] = stringOr(value, "text");
	}
	return values;
}

std::vector<CatalogEntry> readCatalog(const json &message)
{
	std::vector<CatalogEntry> catalog;
	const auto it = message.find("fields");
	if (it == message.end() || !it->is_array())
		return catalog;
	for (const auto &field : *it) {
		if (!field.is_object())
			continue;
		CatalogEntry entry{stringOr(field, "id"), stringOr(field, "label")};
		if (entry.id.empty())
			continue;
		if (entry.label.empty())
			entry.label = entry.id;
		catalog.push_back(std::move(entry));
	}
	return catalog;
}

} // namespace

std::string helloMessage(const ConnectionSettings &settings, const std::string &language)
{
	json hello = {
		{"type", "hello"},
		{"role", "plugin"},
		{"protocolVersion", kProtocolVersion},
		{"stationId", settings.stationId},
		{"token", settings.token},
		{"subscribe", "all"},
		{"language", language},
	};
	// Invalid UTF-8 (pasted token…) is replaced rather than thrown.
	return hello.dump(-1, ' ', false, json::error_handler_t::replace);
}

std::string pongMessage()
{
	return R"({"type":"pong"})";
}

ServerMessage parseServerMessage(std::string_view text)
{
	ServerMessage message;
	const json data = json::parse(text, nullptr, false);
	if (data.is_discarded() || !data.is_object())
		return message;
	const std::string type = stringOr(data, "type");
	if (type == "welcome") {
		message.type = ServerMessage::Type::Welcome;
		message.serverVersion = stringOr(data, "serverVersion");
	} else if (type == "snapshot" || type == "values") {
		message.type = type == "snapshot" ? ServerMessage::Type::Snapshot : ServerMessage::Type::Values;
		message.values = readValues(data);
	} else if (type == "catalog") {
		message.type = ServerMessage::Type::Catalog;
		message.catalog = readCatalog(data);
	} else if (type == "ping") {
		message.type = ServerMessage::Type::Ping;
	} else if (type == "error") {
		message.type = ServerMessage::Type::Error;
		message.errorCode = stringOr(data, "code");
		message.errorMessage = stringOr(data, "message");
	} else if (!type.empty()) {
		message.type = ServerMessage::Type::Other;
	}
	return message;
}

bool isFinalError(std::string_view code)
{
	for (const Refusal &refusal : kRefusals)
		if (refusal.code == code)
			return true;
	return false;
}

bool isFinalCloseCode(int code)
{
	for (const Refusal &refusal : kRefusals)
		if (refusal.closeCode == code)
			return true;
	return false;
}

std::string languageForLocale(std::string_view locale)
{
	return locale.substr(0, 2) == "fr" ? "fr" : "en";
}

} // namespace texte_distant
