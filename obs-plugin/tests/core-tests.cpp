// Unit tests of the plugin core (no OBS, no network): a failed check prints its line and the
// program exits with an error, which ctest reports.
#include "field-store.hpp"
#include "protocol.hpp"
#include "settings.hpp"
#include "version.hpp"

#include <nlohmann/json.hpp>

#include <functional>
#include <iostream>
#include <string>
#include <vector>

using namespace texte_distant;

namespace {

int failures = 0;

#define CHECK(condition)                                                                         \
	do {                                                                                     \
		if (!(condition)) {                                                              \
			++failures;                                                              \
			std::cerr << __FILE__ << ':' << __LINE__ << ": " << #condition << '\n'; \
		}                                                                                \
	} while (false)

void serverAddresses()
{
	CHECK(websocketUrl("http://127.0.0.1:8787") == "ws://127.0.0.1:8787/ws");
	CHECK(websocketUrl("https://tournoi.example.org/") == "wss://tournoi.example.org/ws");
	CHECK(websocketUrl("  192.168.1.20:8787  ") == "ws://192.168.1.20:8787/ws");
	// The address of the dock works too, as copied from the browser.
	CHECK(websocketUrl("http://pc-obs.lan:8787/dock/") == "ws://pc-obs.lan:8787/ws");
	CHECK(dockUrl("HTTP://pc-obs.lan:8787") == "HTTP://pc-obs.lan:8787/dock/");
	CHECK(!websocketUrl("").has_value());
	CHECK(!websocketUrl("ws://127.0.0.1:8787").has_value());
	CHECK(!websocketUrl("http://").has_value());
	CHECK(!websocketUrl("http://bad host").has_value());
}

void completeSettings()
{
	CHECK(isComplete({"127.0.0.1:8787", "main", "secret"}));
	CHECK(!isComplete({"127.0.0.1:8787", " ", "secret"}));
	CHECK(!isComplete({"127.0.0.1:8787", "main", ""}));
	CHECK(!isComplete({"", "main", "secret"}));
	CHECK((ConnectionSettings{"a", "b", "c"} != ConnectionSettings{"a", "b", "d"}));
}

void hello()
{
	const auto text = helloMessage({"http://x", " main ", " secret\n"}, "fr");
	const auto data = nlohmann::json::parse(text);
	CHECK(data["type"] == "hello");
	CHECK(data["role"] == "plugin");
	CHECK(data["protocolVersion"] == kProtocolVersion);
	CHECK(data["stationId"] == "main");
	CHECK(data["token"] == "secret");
	CHECK(data["subscribe"] == "all");
	CHECK(data["language"] == "fr");
	// A token pasted with invalid UTF-8 does not throw.
	CHECK(!helloMessage({"http://x", "main", std::string("\xff\xfe")}, "en").empty());
	CHECK(nlohmann::json::parse(pongMessage())["type"] == "pong");
}

void serverMessages()
{
	auto welcome = parseServerMessage(R"({"type":"welcome","serverVersion":"1.2.3","protocolVersion":1})");
	CHECK(welcome.type == ServerMessage::Type::Welcome);
	CHECK(welcome.serverVersion == "1.2.3");
	CHECK(welcome.protocolVersion == 1);

	auto snapshot = parseServerMessage(R"({"type":"snapshot","stationId":"main","values":{
		"tournament.name":{"text":"Finale","origin":"api","updatedAt":"x"},
		"round.timer":{"text":"12:00"},
		"broken":"no object"}})");
	CHECK(snapshot.type == ServerMessage::Type::Snapshot);
	CHECK(snapshot.values.size() == 2);
	CHECK(snapshot.values["tournament.name"] == "Finale");
	CHECK(snapshot.values["round.timer"] == "12:00");

	auto values = parseServerMessage(R"({"type":"values","values":{"slot.A.p1.life":{"text":"17"}}})");
	CHECK(values.type == ServerMessage::Type::Values);
	CHECK(values.values["slot.A.p1.life"] == "17");

	auto catalog = parseServerMessage(R"({"type":"catalog","stationId":"main","fields":[
		{"id":"tournament.name","label":"Tournoi · nom","slotId":null},
		{"id":"slot.A.p1.name","label":"Slot A · joueur 1 · nom","slotId":"A"},
		{"id":"","label":"ignored"},
		{"id":"raw:mode"}, 42]})");
	CHECK(catalog.type == ServerMessage::Type::Catalog);
	CHECK(catalog.catalog.size() == 3);
	CHECK(catalog.catalog[0].label == "Tournoi · nom");
	CHECK(catalog.catalog[0].slotId.empty());
	CHECK(catalog.catalog[1].slotId == "A");
	CHECK(catalog.catalog[2].label == "raw:mode"); // no label: the id

	auto error = parseServerMessage(R"({"type":"error","code":"AUTH_FAILED","message":"Jeton refusé"})");
	CHECK(error.type == ServerMessage::Type::Error);
	CHECK(error.errorCode == "AUTH_FAILED");
	CHECK(error.errorMessage == "Jeton refusé");

	CHECK(parseServerMessage(R"({"type":"ping"})").type == ServerMessage::Type::Ping);
	CHECK(parseServerMessage(R"({"type":"stations","stations":[]})").type == ServerMessage::Type::Other);
	for (const char *bad : {"", "not json", "[1,2]", "{\"values\":{}}", "{\"type\":3}", "{\"type\":\"welcome\""})
		CHECK(parseServerMessage(bad).type == ServerMessage::Type::Invalid);
}

void finalErrors()
{
	CHECK(isFinalError("AUTH_FAILED"));
	CHECK(isFinalError("TOKEN_CHANGED"));
	CHECK(isFinalError("PROTOCOL_VERSION"));
	CHECK(!isFinalError("STATION_NOT_FOUND"));
	CHECK(!isFinalError("BAD_MESSAGE"));
	CHECK(isFinalCloseCode(4401) && isFinalCloseCode(4409) && isFinalCloseCode(4426));
	CHECK(!isFinalCloseCode(1000) && !isFinalCloseCode(4404));
}

void locales()
{
	CHECK(languageForLocale("fr-FR") == "fr");
	CHECK(languageForLocale("fr-CA") == "fr");
	CHECK(languageForLocale("en-US") == "en");
	CHECK(languageForLocale("de-DE") == "en");
	CHECK(languageForLocale("") == "en");
}

void fieldStore()
{
	FieldStore store;
	const auto start = store.valuesVersion();
	store.replaceValues({{"a", "1"}, {"b", "2"}});
	CHECK(store.valuesVersion() > start);
	CHECK(store.text("a") == "1");

	auto version = store.valuesVersion();
	store.mergeValues({{"b", "3"}, {"c", ""}});
	CHECK(store.valuesVersion() > version);
	CHECK(store.text("a") == "1");
	CHECK(store.text("b") == "3");
	CHECK(store.text("c") == ""); // known and empty: not the fallback text
	CHECK(!store.text("d").has_value());

	version = store.valuesVersion();
	store.mergeValues({});
	CHECK(store.valuesVersion() == version);

	store.replaceValues({{"c", "4"}});
	CHECK(!store.text("a").has_value());

	const auto catalogVersion = store.catalogVersion();
	store.setCatalog({{"a", "A", ""}});
	CHECK(store.catalogVersion() > catalogVersion);
	CHECK(store.catalog().size() == 1);

	store.clear();
	CHECK(!store.text("c").has_value());
	CHECK(store.catalog().empty());
}

void versions()
{
	CHECK(isNewerVersion("v1.2.0", "1.1.9"));
	CHECK(isNewerVersion("1.10.0", "1.9.3"));
	CHECK(isNewerVersion("2.0.0", "1.99.99"));
	CHECK(!isNewerVersion("v1.2.0", "1.2.0"));
	CHECK(!isNewerVersion("1.1.0", "1.2.0"));
	CHECK(!isNewerVersion("v1.3.0-rc.1", "1.2.0")); // pre-releases are not offered
	CHECK(!isNewerVersion("", "1.2.0"));

	CHECK(releaseTag(R"({"tag_name":"v1.4.0","draft":false,"prerelease":false})") == "v1.4.0");
	CHECK(!releaseTag(R"({"tag_name":"v1.4.0","prerelease":true})").has_value());
	CHECK(!releaseTag(R"({"message":"Not Found"})").has_value());
	CHECK(!releaseTag("<html>").has_value());
}

} // namespace

int main()
{
	const std::vector<std::function<void()>> tests = {serverAddresses, completeSettings, hello,      serverMessages,
							  finalErrors,     locales,          fieldStore, versions};
	for (const auto &test : tests)
		test();
	if (failures > 0) {
		std::cerr << failures << " check(s) failed\n";
		return 1;
	}
	std::cout << "All checks passed\n";
	return 0;
}
