// Settings dialog of the plugin: menu Tools → Texte distant… (PLAN.md §16).
#pragma once

#include <functional>

namespace texte_distant {

struct PluginSettings;

/**
 * Opens the dialog (one at a time, not modal). `apply` is called with the saved settings: it
 * reconnects and shows or hides the dock. UI thread only.
 */
void openSettingsDialog(std::function<void(const PluginSettings &)> apply);

} // namespace texte_distant
