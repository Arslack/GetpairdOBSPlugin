// Settings of the plugin for this OBS (menu Tools → Texte distant…), kept in the module config.
#pragma once

#include "core/settings.hpp"

#include <string>

namespace texte_distant {

struct PluginSettings {
	ConnectionSettings connection;
	/** Add the web dock of the server to OBS (needs the OBS browser panel). */
	bool showDock = true;
	/** Look for a new release on GitHub when OBS starts. */
	bool checkUpdates = true;
	/** Release the user chose not to be told about again. */
	std::string ignoredVersion;
};

/** Settings of the module config, read on the first call (UI thread only). */
PluginSettings loadPluginSettings();
/** Trims the connection values and keeps them; false if the file could not be written (logged). */
bool savePluginSettings(const PluginSettings &settings);

} // namespace texte_distant
