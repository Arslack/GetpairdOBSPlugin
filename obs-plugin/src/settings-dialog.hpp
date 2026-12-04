// Settings dialog of the plugin: menu Tools → Texte distant… (PLAN.md §16).
#pragma once

#include <functional>

namespace texte_distant {

struct ConnectionStatus;
struct PluginSettings;

/**
 * Opens the dialog (one at a time, not modal). `apply` is called with the saved settings: it
 * reconnects and shows or hides the dock. UI thread only.
 */
void openSettingsDialog(std::function<void(const PluginSettings &)> apply);

/** Shows a new connection status in the dialog, if it is open. UI thread only. */
void showConnectionStatus(const ConnectionStatus &status);

} // namespace texte_distant
