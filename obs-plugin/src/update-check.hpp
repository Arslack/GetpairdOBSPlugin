// Looks for a new release of the plugin on GitHub when OBS starts (PLAN.md §16).
#pragma once

#include <string>

namespace texte_distant {

/** Starts the check in the background; tells the user on the UI thread, unless `ignoredVersion`. */
void startUpdateCheck(const std::string &ignoredVersion);
/** Waits for the check (module unload); no message is shown after this. */
void stopUpdateCheck();

} // namespace texte_distant
