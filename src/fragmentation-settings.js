export function estimateFragmentation(fileSizes, totalFragments, recoveryThreshold) {
  const ratio = totalFragments / recoveryThreshold;
  const extraPercent = (ratio - 1) * 100;
  const totalPercent = ratio * 100;
  const files = fileSizes.map(({ name, size }) => ({ name, originalSize: size, estimatedSize: Math.ceil(size * ratio) }));
  return {
    ratio,
    extraPercent,
    totalPercent,
    files,
    originalTotal: files.reduce((total, file) => total + file.originalSize, 0),
    estimatedTotal: files.reduce((total, file) => total + file.estimatedSize, 0),
  };
}

export function renderProviderStatus({ countElement, listElement, providers, documentObject, translate }) {
  listElement.replaceChildren();
  if (!Array.isArray(providers)) {
    countElement.textContent = translate("providerCountUnavailable");
    return;
  }
  countElement.textContent = translate("providerCount").replace("{count}", String(providers.length));
  for (const provider of providers) {
    const card = documentObject.createElement("article");
    card.className = "provider-status-card";
    const heading = documentObject.createElement("h4");
    heading.textContent = provider.name;
    const assigned = documentObject.createElement("p");
    assigned.textContent = translate("providerAssignedFragments").replace("{count}", String(provider.assignedFragments));
    const uploaded = documentObject.createElement("p");
    uploaded.textContent = translate("providerUploadedFragments").replace("{count}", String(provider.uploadedFragments));
    card.append(heading, assigned, uploaded);
    listElement.append(card);
  }
}

export function initializeFragmentationSettings({ root, documentObject = document, translate, getProviders = () => null }) {
  const totalInput = root.querySelector("#total-fragments");
  const thresholdInput = root.querySelector("#recovery-threshold");
  const totalOutput = root.querySelector("#total-fragments-value");
  const thresholdOutput = root.querySelector("#recovery-threshold-value");
  const summary = root.querySelector("#fragmentation-summary");
  const overhead = root.querySelector("#fragmentation-overhead");
  const fileEstimates = root.querySelector("#fragmentation-file-estimates");
  const fileInput = root.querySelector("#fragmentation-files");
  const providerCount = root.querySelector("#provider-count");
  const providerList = root.querySelector("#provider-status-list");
  const locale = documentObject.documentElement.lang;
  const numberFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const formatBytes = (size) => `${new Intl.NumberFormat(locale).format(size)} B`;
  let selectedFiles = [];

  function render() {
    const total = Number(totalInput.value);
    const threshold = Number(thresholdInput.value);
    totalOutput.textContent = String(total);
    thresholdOutput.textContent = String(threshold);
    summary.textContent = translate("fragmentationSummary")
      .replace("{n}", String(total))
      .replace("{k}", String(threshold))
      .replace("{missing}", String(total - threshold));
    const estimate = estimateFragmentation(selectedFiles, total, threshold);
    overhead.textContent = translate("fragmentationOverhead")
      .replace("{ratio}", numberFormat.format(estimate.ratio))
      .replace("{extra}", numberFormat.format(estimate.extraPercent))
      .replace("{total}", numberFormat.format(estimate.totalPercent));
    fileEstimates.replaceChildren();
    fileEstimates.hidden = selectedFiles.length === 0;
    for (const file of estimate.files) {
      const line = documentObject.createElement("p");
      line.textContent = translate("fragmentationFileEstimate")
        .replace("{name}", file.name)
        .replace("{original}", formatBytes(file.originalSize))
        .replace("{estimated}", formatBytes(file.estimatedSize));
      fileEstimates.append(line);
    }
    if (selectedFiles.length > 1) {
      const totalLine = documentObject.createElement("p");
      totalLine.textContent = translate("fragmentationTotalEstimate")
        .replace("{count}", String(selectedFiles.length))
        .replace("{original}", formatBytes(estimate.originalTotal))
        .replace("{estimated}", formatBytes(estimate.estimatedTotal));
      fileEstimates.append(totalLine);
    }
    renderProviderStatus({ countElement: providerCount, listElement: providerList, providers: getProviders(), documentObject, translate });
  }

  totalInput.addEventListener("input", () => {
    const total = Number(totalInput.value);
    thresholdInput.max = String(total - 1);
    if (Number(thresholdInput.value) > total - 1) thresholdInput.value = String(total - 1);
    render();
  });
  thresholdInput.addEventListener("input", render);
  fileInput.addEventListener("change", () => {
    selectedFiles = [...fileInput.files].map(({ name, size }) => ({ name, size }));
    render();
  });
  render();

  return {
    getSettings() { return { totalFragments: Number(totalInput.value), recoveryThreshold: Number(thresholdInput.value) }; },
    getEstimate() { return estimateFragmentation(selectedFiles, Number(totalInput.value), Number(thresholdInput.value)); },
  };
}
