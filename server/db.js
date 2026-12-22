let database;

function setDatabase(nextDatabase) {
  database = nextDatabase;
}

function getDatabase() {
  if (!database) throw new Error("The PostgreSQL database has not started.");
  return database;
}

module.exports = {
  query: (...args) => getDatabase().query(...args),
  transaction: (callback) => getDatabase().transaction(callback),
  isReady: () => (database ? database.isReady() : false),
  setDatabase,
};
