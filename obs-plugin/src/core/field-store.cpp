#include "field-store.hpp"

namespace texte_distant {

void FieldStore::replaceValues(const std::map<std::string, std::string> &values)
{
	{
		std::lock_guard lock(mutex_);
		values_ = values;
	}
	valuesVersion_.fetch_add(1, std::memory_order_acq_rel);
}

void FieldStore::mergeValues(const std::map<std::string, std::string> &values)
{
	if (values.empty())
		return;
	{
		std::lock_guard lock(mutex_);
		for (const auto &[id, text] : values)
			values_[id] = text;
	}
	valuesVersion_.fetch_add(1, std::memory_order_acq_rel);
}

void FieldStore::setCatalog(std::vector<CatalogEntry> catalog)
{
	{
		std::lock_guard lock(mutex_);
		catalog_ = std::move(catalog);
	}
	catalogVersion_.fetch_add(1, std::memory_order_acq_rel);
}

void FieldStore::clear()
{
	{
		std::lock_guard lock(mutex_);
		values_.clear();
		catalog_.clear();
	}
	valuesVersion_.fetch_add(1, std::memory_order_acq_rel);
	catalogVersion_.fetch_add(1, std::memory_order_acq_rel);
}

std::optional<std::string> FieldStore::text(const std::string &fieldId) const
{
	std::lock_guard lock(mutex_);
	const auto it = values_.find(fieldId);
	if (it == values_.end())
		return std::nullopt;
	return it->second;
}

std::vector<CatalogEntry> FieldStore::catalog() const
{
	std::lock_guard lock(mutex_);
	return catalog_;
}

} // namespace texte_distant
