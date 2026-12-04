// Versions of the plugin and of the GitHub Releases (update check).
#pragma once

#include <optional>
#include <string>
#include <string_view>

namespace texte_distant {

/** `candidate` (e.g. `v1.2.0`) is a newer release than `current` (e.g. `1.1.3`). */
bool isNewerVersion(std::string_view candidate, std::string_view current);

/** Tag of the release from the GitHub API answer (`releases/latest`), if any. */
std::optional<std::string> releaseTag(std::string_view githubAnswer);

} // namespace texte_distant
