// Last known values and field list of the station, shared between the network thread and OBS.
#pragma once

#include "protocol.hpp"

#include <atomic>
#include <cstdint>
#include <map>
#include <mutex>
#include <optional>
#include <string>
#include <vector>

namespace texte_distant {

/**
 * Written by the network thread, read by the sources on the graphics thread. Values are kept
 * when the connection drops (PLAN.md §16: the last value stays on screen).
 */
class FieldStore {
public:
	/** Full state of the station (`snapshot`): fields missing from it are removed. */
	void replaceValues(const std::map<std::string, std::string> &values);
	/** Only the fields that changed (`values`). */
	void mergeValues(const std::map<std::string, std::string> &values);
	void setCatalog(std::vector<CatalogEntry> catalog);
	/** Another station: nothing of the old one must stay on screen. */
	void clear();

	std::optional<std::string> text(const std::string &fieldId) const;
	std::vector<CatalogEntry> catalog() const;

	/** Changes on each update of the values: a source only reads them again when it moved. */
	std::uint64_t valuesVersion() const { return valuesVersion_.load(std::memory_order_acquire); }
	std::uint64_t catalogVersion() const { return catalogVersion_.load(std::memory_order_acquire); }

private:
	mutable std::mutex mutex_;
	std::map<std::string, std::string> values_;
	std::vector<CatalogEntry> catalog_;
	std::atomic<std::uint64_t> valuesVersion_{0};
	std::atomic<std::uint64_t> catalogVersion_{0};
};

} // namespace texte_distant
