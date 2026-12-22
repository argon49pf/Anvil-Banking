let logger;

function setLogger(nextLogger) {
  logger = nextLogger;
}

function logError(error, message) {
  if (!logger) {
    console.error(message, error);
    return;
  }
  logger.error({ err: error }, message);
}

module.exports = { logError, setLogger };
