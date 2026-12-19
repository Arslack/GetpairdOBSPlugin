// Web dock of the server inside OBS (PLAN.md §16).
#pragma once

#include <string>

namespace texte_distant {

/**
 * Shows the dock at `url` in an OBS dock, or removes it when `url` is empty. Needs the browser
 * panel of OBS (obs-browser); returns false when it is missing (Linux without browser, Wayland).
 * A browser still starting is waited for: the dock comes once it is ready. UI thread only.
 */
bool showBrowserDock(const std::string &url);

/** Stops waiting for the browser, when OBS exits. UI thread only. */
void stopBrowserDock();

} // namespace texte_distant
