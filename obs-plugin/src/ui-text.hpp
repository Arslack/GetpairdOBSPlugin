// Texts of the plugin interface, from data/locale/<language>.ini.
#pragma once

#include <obs-module.h>

#include <QString>

namespace texte_distant {

inline QString uiText(const char *key)
{
	return QString::fromUtf8(obs_module_text(key));
}

} // namespace texte_distant
