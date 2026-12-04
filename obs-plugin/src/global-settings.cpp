#include "global-settings.hpp"

#include <obs-module.h>
#include <plugin-support.h>
#include <util/platform.h>

namespace texte_distant {

namespace {

constexpr const char *kFile = "settings.json";

std::string configPath()
{
	char *path = obs_module_config_path(kFile);
	std::string result = path ? path : "";
	bfree(path);
	return result;
}

/** The values as they are used: without the spaces of a copy and paste. */
ConnectionSettings trimmed(const ConnectionSettings &connection)
{
	return {trim(connection.serverUrl), trim(connection.stationId), trim(connection.token)};
}

PluginSettings readFile()
{
	PluginSettings settings;
	const std::string path = configPath();
	obs_data_t *data = path.empty() ? nullptr : obs_data_create_from_json_file_safe(path.c_str(), "bak");
	if (!data)
		return settings; // first start
	obs_data_set_default_bool(data, "show_dock", true);
	obs_data_set_default_bool(data, "check_updates", true);
	settings.connection = trimmed({obs_data_get_string(data, "server_url"), obs_data_get_string(data, "station_id"),
				       obs_data_get_string(data, "token")});
	settings.showDock = obs_data_get_bool(data, "show_dock");
	settings.checkUpdates = obs_data_get_bool(data, "check_updates");
	settings.ignoredVersion = obs_data_get_string(data, "ignored_version");
	obs_data_release(data);
	return settings;
}

/** Read once, then kept in step with each save (UI thread only). */
PluginSettings &cache()
{
	static PluginSettings settings = readFile();
	return settings;
}

} // namespace

PluginSettings loadPluginSettings()
{
	return cache();
}

bool savePluginSettings(const PluginSettings &given)
{
	PluginSettings settings = given;
	settings.connection = trimmed(given.connection);
	cache() = settings;
	char *dir = obs_module_config_path("");
	const bool dirReady = dir && os_mkdirs(dir) != MKDIR_ERROR;
	bfree(dir);
	const std::string path = configPath();
	if (!dirReady || path.empty()) {
		obs_log(LOG_WARNING, "cannot create the settings folder");
		return false;
	}
	obs_data_t *data = obs_data_create();
	obs_data_set_string(data, "server_url", settings.connection.serverUrl.c_str());
	obs_data_set_string(data, "station_id", settings.connection.stationId.c_str());
	// The token is a secret: kept like OBS keeps stream keys, never logged.
	obs_data_set_string(data, "token", settings.connection.token.c_str());
	obs_data_set_bool(data, "show_dock", settings.showDock);
	obs_data_set_bool(data, "check_updates", settings.checkUpdates);
	obs_data_set_string(data, "ignored_version", settings.ignoredVersion.c_str());
	const bool saved = obs_data_save_json_safe(data, path.c_str(), "tmp", "bak");
	obs_data_release(data);
	if (!saved)
		obs_log(LOG_WARNING, "cannot save the settings");
	return saved;
}

} // namespace texte_distant
