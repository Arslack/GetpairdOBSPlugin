#include "version.hpp"

#include <array>
#include <cctype>

#include <nlohmann/json.hpp>

namespace texte_distant {

namespace {

/** `v1.2.3-beta` → {1, 2, 3}; a missing or invalid part counts as 0. */
std::array<long, 3> parts(std::string_view version)
{
	if (!version.empty() && (version.front() == 'v' || version.front() == 'V'))
		version.remove_prefix(1);
	std::array<long, 3> result{0, 0, 0};
	std::size_t index = 0;
	for (char c : version) {
		if (std::isdigit(static_cast<unsigned char>(c))) {
			if (result[index] < 1'000'000)
				result[index] = result[index] * 10 + (c - '0');
		} else if (c == '.' && index < 2) {
			++index;
		} else {
			break; // "-beta", "+build"…
		}
	}
	return result;
}

/** A pre-release (`1.2.0-rc.1`) is never offered as an update. */
bool isPreRelease(std::string_view version)
{
	return version.find('-') != std::string_view::npos;
}

} // namespace

bool isNewerVersion(std::string_view candidate, std::string_view current)
{
	if (candidate.empty() || isPreRelease(candidate))
		return false;
	return parts(candidate) > parts(current);
}

std::optional<std::string> releaseTag(std::string_view githubAnswer)
{
	const auto data = nlohmann::json::parse(githubAnswer, nullptr, false);
	if (data.is_discarded() || !data.is_object())
		return std::nullopt;
	const auto tag = data.find("tag_name");
	const auto draft = data.find("draft");
	const auto prerelease = data.find("prerelease");
	if (tag == data.end() || !tag->is_string())
		return std::nullopt;
	if ((draft != data.end() && draft->is_boolean() && draft->get<bool>()) ||
	    (prerelease != data.end() && prerelease->is_boolean() && prerelease->get<bool>()))
		return std::nullopt;
	return tag->get<std::string>();
}

} // namespace texte_distant
