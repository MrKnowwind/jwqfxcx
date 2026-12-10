function createMemoryRepository(seed) {
  const data = structuredClone(seed)
  function rows(collection) {
    return data[collection] ||= []
  }
  function matches(row, filter) {
    return Object.keys(filter).every(key => row[key] === filter[key])
  }
  return {
    async list(collection, filter = {}) {
      return structuredClone(rows(collection).filter(row => matches(row, filter)))
    },
    async insert(collection, data) {
      if (rows(collection).some(row => row._id === data._id)) throw new Error('duplicate')
      rows(collection).push(structuredClone(data))
    },
    async change(collection, filter, patch) {
      const row = rows(collection).find(item => matches(item, filter))
      if (!row) return false
      Object.assign(row, structuredClone(patch))
      return true
    }
  }
}

module.exports = { createMemoryRepository }
