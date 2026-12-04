// Helpers of the plugin interface (Qt, UI thread).
#pragma once

#include <obs-module.h>

#include <QString>

#include <functional>
#include <memory>

namespace texte_distant {

/** Text of the interface, from data/locale/<language>.ini. */
inline QString uiText(const char *key)
{
	return QString::fromUtf8(obs_module_text(key));
}

/** Runs `task` on the UI thread of OBS, from any thread. */
inline void runOnUi(std::function<void()> task)
{
	obs_queue_task(
		OBS_TASK_UI,
		[](void *data) {
			const std::unique_ptr<std::function<void()>> queued(static_cast<std::function<void()> *>(data));
			(*queued)();
		},
		new std::function<void()>(std::move(task)), false);
}

} // namespace texte_distant
