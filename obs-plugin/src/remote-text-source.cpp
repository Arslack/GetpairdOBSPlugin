// "Texte distant" source: a native OBS text source whose text comes from the server
// (PLAN.md §16). The text source is private and drawn by this one; its formatting properties
// (font, colour, outline, alignment…) are shown under the choice of the field.
#include "remote-text-source.hpp"

#include "connection.hpp"

#include <obs-module.h>
#include <plugin-support.h>

#include <cstdint>
#include <string>

namespace texte_distant {

namespace {

constexpr const char *kSourceId = "remote_text";
constexpr const char *kField = "td_field";
constexpr const char *kFallback = "td_fallback";
constexpr const char *kRefresh = "td_refresh";
constexpr const char *kFormat = "td_format";

#ifdef _WIN32
constexpr const char *kTextSourceId = "text_gdiplus_v3";
/** Properties of the text source that the plugin drives (text, file, chat log). */
constexpr const char *kDrivenProperties[] = {"text", "read_from_file", "file", "chatlog", "chatlog_lines"};
constexpr const char *kFileSwitches[] = {"read_from_file", "chatlog"};
#else
constexpr const char *kTextSourceId = "text_ft2_source_v2";
constexpr const char *kDrivenProperties[] = {"text", "from_file", "text_file", "log_mode", "log_lines"};
constexpr const char *kFileSwitches[] = {"from_file", "log_mode"};
#endif

struct RemoteText {
	obs_source_t *self = nullptr;
	obs_source_t *text = nullptr;
	std::string field;
	std::string fallback;
	/** Text given to the text source, and the `valuesVersion` it was read at. */
	std::string shown;
	std::uint64_t seenVersion = UINT64_MAX;
};

/** Text to display: the value of the field, or the fallback text while it is unknown. */
std::string currentText(const RemoteText &source)
{
	if (source.field.empty())
		return source.fallback;
	return Connection::instance().store().text(source.field).value_or(source.fallback);
}

/** Settings of the text source: ours, with the text and without reading a file. */
obs_data_t *textSettings(obs_data_t *settings, const std::string &text)
{
	obs_data_t *data = obs_data_create();
	obs_data_apply(data, settings);
	obs_data_erase(data, kField);
	obs_data_erase(data, kFallback);
	for (const char *name : kFileSwitches)
		obs_data_set_bool(data, name, false);
	obs_data_set_string(data, "text", text.c_str());
	return data;
}

void setText(RemoteText &source, const std::string &text)
{
	obs_data_t *data = obs_data_create();
	obs_data_set_string(data, "text", text.c_str());
	obs_source_update(source.text, data);
	obs_data_release(data);
	source.shown = text;
}

/** Copies the defaults of the text source (font, colours…) as ours. */
void copyDefaults(obs_data_t *from, obs_data_t *to)
{
	for (obs_data_item_t *item = obs_data_first(from); item; obs_data_item_next(&item)) {
		const char *name = obs_data_item_get_name(item);
		switch (obs_data_item_gettype(item)) {
		case OBS_DATA_STRING:
			obs_data_set_default_string(to, name, obs_data_item_get_default_string(item));
			break;
		case OBS_DATA_NUMBER:
			if (obs_data_item_numtype(item) == OBS_DATA_NUM_DOUBLE)
				obs_data_set_default_double(to, name, obs_data_item_get_default_double(item));
			else
				obs_data_set_default_int(to, name, obs_data_item_get_default_int(item));
			break;
		case OBS_DATA_BOOLEAN:
			obs_data_set_default_bool(to, name, obs_data_item_get_default_bool(item));
			break;
		case OBS_DATA_OBJECT: {
			obs_data_t *object = obs_data_item_get_default_obj(item);
			if (object) {
				obs_data_set_default_obj(to, name, object);
				obs_data_release(object);
			}
			break;
		}
		default:
			break;
		}
	}
}

const char *getName(void *)
{
	return obs_module_text("RemoteText");
}

/** Reads our settings; returns those of the text source (to release). */
obs_data_t *readSettings(RemoteText &source, obs_data_t *settings)
{
	source.field = obs_data_get_string(settings, kField);
	source.fallback = obs_data_get_string(settings, kFallback);
	source.shown = currentText(source);
	return textSettings(settings, source.shown);
}

void *create(obs_data_t *settings, obs_source_t *self)
{
	auto *source = new RemoteText();
	source->self = self;
	obs_data_t *data = readSettings(*source, settings);
	source->text = obs_source_create_private(kTextSourceId, "texte-distant-text", data);
	obs_data_release(data);
	if (!source->text)
		obs_log(LOG_ERROR, "text source %s not available", kTextSourceId);
	return source;
}

void destroy(void *data)
{
	auto *source = static_cast<RemoteText *>(data);
	obs_source_release(source->text);
	delete source;
}

void update(void *data, obs_data_t *settings)
{
	auto *source = static_cast<RemoteText *>(data);
	obs_data_t *text = readSettings(*source, settings);
	// Reset, not merged: a property put back to its default must reach the text source too.
	if (source->text)
		obs_source_reset_settings(source->text, text);
	obs_data_release(text);
}

void getDefaults(obs_data_t *settings)
{
	obs_data_set_default_string(settings, kField, "");
	obs_data_set_default_string(settings, kFallback, "");
	obs_data_t *defaults = obs_get_source_defaults(kTextSourceId);
	if (defaults) {
		copyDefaults(defaults, settings);
		obs_data_release(defaults);
	}
}

/** Fields of the station, grouped as the server sends them; the chosen one is always listed. */
void fillFields(obs_property_t *list, const std::string &chosen)
{
	obs_property_list_clear(list);
	obs_property_list_add_string(list, obs_module_text("Field.None"), "");
	bool chosenListed = chosen.empty();
	for (const auto &entry : Connection::instance().store().catalog()) {
		obs_property_list_add_string(list, entry.label.c_str(), entry.id.c_str());
		chosenListed = chosenListed || entry.id == chosen;
	}
	if (!chosenListed) {
		// Not connected yet, or the field was removed: the choice is kept, not lost.
		const std::string label = chosen + " " + obs_module_text("Field.Unavailable");
		obs_property_list_add_string(list, label.c_str(), chosen.c_str());
	}
}

/**
 * Field chosen in the settings of the source. Read from OBS rather than from `RemoteText`: the
 * properties live on the UI thread, `update` runs on the graphics thread.
 */
std::string chosenField(const RemoteText *source)
{
	if (!source)
		return {};
	obs_data_t *settings = obs_source_get_settings(source->self);
	std::string field = obs_data_get_string(settings, kField);
	obs_data_release(settings);
	return field;
}

bool refreshFields(obs_properties_t *props, obs_property_t *, void *data)
{
	fillFields(obs_properties_get(props, kField), chosenField(static_cast<RemoteText *>(data)));
	return true;
}

obs_properties_t *getProperties(void *data)
{
	auto *source = static_cast<RemoteText *>(data);
	obs_properties_t *props = obs_properties_create();

	obs_property_t *field = obs_properties_add_list(props, kField, obs_module_text("Field"), OBS_COMBO_TYPE_LIST,
							OBS_COMBO_FORMAT_STRING);
	fillFields(field, chosenField(source));
	obs_property_set_long_description(field, obs_module_text("Field.Description"));
	obs_properties_add_button2(props, kRefresh, obs_module_text("Field.Refresh"), refreshFields, source);
	obs_property_t *fallback =
		obs_properties_add_text(props, kFallback, obs_module_text("Fallback"), OBS_TEXT_DEFAULT);
	obs_property_set_long_description(fallback, obs_module_text("Fallback.Description"));

	// Formatting of the text source, without what the plugin drives.
	obs_properties_t *format = obs_get_source_properties(kTextSourceId);
	if (format) {
		for (const char *name : kDrivenProperties)
			obs_properties_remove_by_name(format, name);
		obs_properties_add_group(props, kFormat, obs_module_text("Format"), OBS_GROUP_NORMAL, format);
	}
	return props;
}

void videoTick(void *data, float)
{
	auto *source = static_cast<RemoteText *>(data);
	if (!source->text)
		return;
	const std::uint64_t version = Connection::instance().store().valuesVersion();
	if (version == source->seenVersion)
		return;
	source->seenVersion = version;
	const std::string text = currentText(*source);
	if (text != source->shown)
		setText(*source, text);
}

void videoRender(void *data, gs_effect_t *)
{
	auto *source = static_cast<RemoteText *>(data);
	if (source->text)
		obs_source_video_render(source->text);
}

uint32_t getWidth(void *data)
{
	auto *source = static_cast<RemoteText *>(data);
	return source->text ? obs_source_get_width(source->text) : 0;
}

uint32_t getHeight(void *data)
{
	auto *source = static_cast<RemoteText *>(data);
	return source->text ? obs_source_get_height(source->text) : 0;
}

void enumSources(void *data, obs_source_enum_proc_t callback, void *param)
{
	auto *source = static_cast<RemoteText *>(data);
	if (source->text)
		callback(source->self, source->text, param);
}

} // namespace

void registerRemoteTextSource()
{
	obs_source_info info = {};
	info.id = kSourceId;
	info.type = OBS_SOURCE_TYPE_INPUT;
	info.output_flags = OBS_SOURCE_VIDEO | OBS_SOURCE_CUSTOM_DRAW;
	info.icon_type = OBS_ICON_TYPE_TEXT;
	info.get_name = getName;
	info.create = create;
	info.destroy = destroy;
	info.update = update;
	info.get_defaults = getDefaults;
	info.get_properties = getProperties;
	info.video_tick = videoTick;
	info.video_render = videoRender;
	info.get_width = getWidth;
	info.get_height = getHeight;
	info.enum_active_sources = enumSources;
	info.enum_all_sources = enumSources;
	obs_register_source(&info);
}

} // namespace texte_distant
