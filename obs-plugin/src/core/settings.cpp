#include "settings.hpp"

#include <algorithm>
#include <cctype>

namespace texte_distant {

namespace {

bool startsWith(const std::string &text, const std::string &prefix)
{
	return text.size() >= prefix.size() &&
	       std::equal(prefix.begin(), prefix.end(), text.begin(), [](char a, char b) {
		       return std::tolower(static_cast<unsigned char>(a)) ==
			      std::tolower(static_cast<unsigned char>(b));
	       });
}

bool endsWith(const std::string &text, const std::string &suffix)
{
	return text.size() >= suffix.size() && text.compare(text.size() - suffix.size(), suffix.size(), suffix) == 0;
}

} // namespace

std::string trim(const std::string &text)
{
	const auto isSpace = [](unsigned char c) {
		return std::isspace(c) != 0;
	};
	auto begin = std::find_if_not(text.begin(), text.end(), isSpace);
	auto end = std::find_if_not(text.rbegin(), text.rend(), isSpace).base();
	return begin < end ? std::string(begin, end) : std::string();
}

bool isComplete(const ConnectionSettings &settings)
{
	return normalizeServerUrl(settings.serverUrl).has_value() && !trim(settings.stationId).empty() &&
	       !trim(settings.token).empty();
}

std::optional<std::string> normalizeServerUrl(const std::string &serverUrl)
{
	std::string url = trim(serverUrl);
	if (url.empty())
		return std::nullopt;
	if (!startsWith(url, "http://") && !startsWith(url, "https://")) {
		if (url.find("://") != std::string::npos)
			return std::nullopt; // ws://, ftp://… : not a server address
		url = "http://" + url;
	}
	const auto hostStart = url.find("://") + 3;
	// The scheme in lower case: `HTTPS://` must give `wss://`.
	for (std::size_t i = 0; i < hostStart; ++i)
		url[i] = static_cast<char>(std::tolower(static_cast<unsigned char>(url[i])));
	std::string rest = url.substr(hostStart);
	while (endsWith(rest, "/"))
		rest.pop_back();
	if (endsWith(rest, "/dock"))
		rest.resize(rest.size() - 5);
	while (endsWith(rest, "/"))
		rest.pop_back();
	if (rest.empty() || rest.front() == '/' || rest.find_first_of(" \t") != std::string::npos)
		return std::nullopt;
	return url.substr(0, hostStart) + rest;
}

std::optional<std::string> websocketUrl(const std::string &serverUrl)
{
	const auto url = normalizeServerUrl(serverUrl);
	if (!url)
		return std::nullopt;
	// "http" → "ws", "https" → "wss": the rest of the scheme is kept.
	return "ws" + url->substr(4) + "/ws";
}

std::optional<std::string> dockUrl(const std::string &serverUrl)
{
	const auto url = normalizeServerUrl(serverUrl);
	if (!url)
		return std::nullopt;
	return *url + "/dock/";
}

} // namespace texte_distant
