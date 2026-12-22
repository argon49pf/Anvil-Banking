/**
 * Send the standard AP JSON error response.
 * @param {{ status: (code: number) => { json: (body: unknown) => unknown } }} response
 * @param {{ requestId?: string }} request
 * @param {{ status: number, code: string, message: string }} error
 */
export function sendHttpError(response, request, error) {
  return response.status(error.status).json({
    error: {
      code: error.code,
      message: error.message,
      requestId: request.requestId,
    },
  });
}

/** Create a JSON 404 handler for requests that do not match a route. */
export function createNotFoundHandler() {
  return (request, response) =>
    sendHttpError(response, request, {
      status: 404,
      code: "AP_HTTP_NOT_FOUND",
      message: "Route not found.",
    });
}

/**
 * Create an Express error handler that hides internal error details.
 * @param {{ onError?: (error: unknown) => void }} [options]
 */
export function createErrorHandler({ onError = () => {} } = {}) {
  if (typeof onError !== "function") {
    throw new TypeError("onError must be a function.");
  }

  return (error, request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }

    onError(error);
    const status =
      Number.isInteger(error?.status) &&
      error.status >= 400 &&
      error.status <= 599
        ? error.status
        : 500;
    const clientError = status < 500;
    const code =
      status === 413
        ? "AP_HTTP_PAYLOAD_TOO_LARGE"
        : clientError
          ? "AP_HTTP_BAD_REQUEST"
          : "AP_HTTP_INTERNAL_ERROR";
    const message =
      status === 413
        ? "Request body is too large."
        : status === 400
          ? "Request body is invalid."
          : "An internal error occurred.";

    sendHttpError(response, request, { status, code, message });
  };
}
