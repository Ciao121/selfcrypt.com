const DEFAULT_SUCCESS_MESSAGE =
  "Vault updated. You can close this page or continue with other operations.";

const DEFAULT_ERROR_MESSAGE =
  "An operation failed. Check its status before closing this page.";

export function createVaultOperationStatus(element) {
  if (!(element instanceof HTMLElement)) {
    throw new TypeError("A status element is required.");
  }

  const activeOperations = new Map();
  let nextOperationId = 1;
  let failures = [];

  function display(state, message) {
    element.hidden = false;
    element.dataset.state = state;
    element.textContent = message;
    element.setAttribute(
      "role",
      state === "warning" || state === "error" ? "alert" : "status",
    );
    element.setAttribute(
      "aria-live",
      state === "warning" || state === "error" ? "assertive" : "polite",
    );
  }

  function displayProgress() {
    const labels = [...activeOperations.values()];
    const count = labels.length;
    const message =
      count === 1
        ? `${labels[0]} is in progress. Do not close this page.`
        : `${count} operations are in progress. Do not close this page.`;

    display("warning", message);
  }

  function finishWithResult(successMessage) {
    if (activeOperations.size > 0) {
      displayProgress();
      return;
    }

    if (failures.length > 0) {
      display("error", failures.join(" "));
      return;
    }

    display("success", successMessage || DEFAULT_SUCCESS_MESSAGE);
  }

  function begin(label = "A vault operation") {
    if (activeOperations.size === 0) {
      failures = [];
    }

    const operationId = nextOperationId++;
    const operationLabel = String(label).trim() || "A vault operation";
    activeOperations.set(operationId, operationLabel);
    displayProgress();

    let settled = false;

    return {
      complete(message = DEFAULT_SUCCESS_MESSAGE) {
        if (settled) {
          return false;
        }

        settled = true;
        activeOperations.delete(operationId);
        finishWithResult(String(message));
        return true;
      },

      fail(message = DEFAULT_ERROR_MESSAGE) {
        if (settled) {
          return false;
        }

        settled = true;
        activeOperations.delete(operationId);
        failures.push(String(message));
        finishWithResult("");
        return true;
      },
    };
  }

  return { begin };
}
