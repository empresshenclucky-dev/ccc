const state = {
  cards: [],
  filteredCards: [],
  drafts: [],
  selectedCard: null,
  search: "",
  type: "all",
  costMax: 40,
  speedMax: 8,
  statusTimer: null,
};

const els = {};
const cardTemplate = document.getElementById("card-template");
const queueTemplate = document.getElementById("queue-template");
const dialog = document.getElementById("card-dialog");
const dialogImage = document.getElementById("dialog-image");
const toast = document.getElementById("toast");

const SUPPORTED_TYPES = ["action", "creature", "field"];
const DAY_LIMIT = 18;
const MAX_IMAGE_BYTES = 4_000_000;

bootstrap();

function bootstrap() {
  els.search = document.getElementById("search");
  els.typeFilter = document.getElementById("type-filter");
  els.costFilter = document.getElementById("cost-filter");
  els.speedFilter = document.getElementById("speed-filter");
  els.costLabel = document.getElementById("cost-label");
  els.speedLabel = document.getElementById("speed-label");
  els.cards = document.getElementById("cards");
  els.queue = document.getElementById("queue");
  els.queueTitle = document.getElementById("queue-title");
  els.cardCount = document.getElementById("card-count");
  els.uploadCount = document.getElementById("upload-count");
  els.cardStatus = document.getElementById("catalog-status");
  els.reload = document.getElementById("reload");
  els.clearQueue = document.getElementById("clear-queue");
  els.dropzone = document.getElementById("dropzone");
  els.fileInput = document.getElementById("file-input");
  els.dialogTitle = document.getElementById("dialog-title");
  els.editName = document.getElementById("edit-name");
  els.editCost = document.getElementById("edit-cost");
  els.editSpeed = document.getElementById("edit-speed");
  els.editType = document.getElementById("edit-type");
  els.editDescription = document.getElementById("edit-description");
  els.saveCard = document.getElementById("save-card");
  els.deleteCard = document.getElementById("delete-card");

  els.search.addEventListener("input", () => {
    state.search = els.search.value.trim().toLowerCase();
    renderCards();
  });

  els.typeFilter.addEventListener("change", () => {
    state.type = els.typeFilter.value;
    renderCards();
  });

  els.costFilter.addEventListener("input", () => {
    state.costMax = Number(els.costFilter.value);
    els.costLabel.textContent = state.costMax;
    renderCards();
  });

  els.speedFilter.addEventListener("input", () => {
    state.speedMax = Number(els.speedFilter.value);
    els.speedLabel.textContent = state.speedMax;
    renderCards();
  });

  els.reload.addEventListener("click", loadCards);
  els.clearQueue.addEventListener("click", clearQueue);
  els.fileInput.addEventListener("change", (event) => handleFiles(event.target.files));

  ["dragenter", "dragover"].forEach((eventName) => {
    els.dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      els.dropzone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    els.dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      els.dropzone.classList.remove("dragover");
    });
  });

  els.dropzone.addEventListener("drop", (event) => handleFiles(event.dataTransfer.files));

  els.saveCard.addEventListener("click", saveSelectedCard);
  els.deleteCard.addEventListener("click", deleteSelectedCard);

  dialog.addEventListener("close", () => {
    state.selectedCard = null;
  });

  loadCards();
}

async function loadCards() {
  setStatus("Loading cards...");
  try {
    const response = await fetch("/api/cards");
    if (!response.ok) {
      throw new Error(await response.text());
    }

    state.cards = await response.json();
    state.filteredCards = state.cards;
    renderCards();
    setStatus(state.cards.length ? `Loaded ${state.cards.length} cards.` : "No cards yet. Drop in a PNG to start the catalogue.");
  } catch (error) {
    console.error(error);
    setStatus("Could not load cards. Check the Vercel function environment variables.");
    showToast("Card load failed");
  }
}

function renderCards() {
  const filtered = state.cards.filter(matchesFilters);
  state.filteredCards = filtered;
  els.cardCount.textContent = String(state.cards.length);
  els.cards.replaceChildren();

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "status";
    empty.textContent = state.cards.length ? "No cards match those filters." : "No cards imported yet.";
    els.cards.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const card of filtered) {
    const node = cardTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector(".card-name").textContent = card.name || "Untitled card";
    node.querySelector(".card-type").textContent = card.type ? card.type.toUpperCase() : "UNKNOWN";
    node.querySelector(".card-cost").textContent = `$${card.cost ?? 0}`;
    node.querySelector(".card-speed").textContent = "●".repeat(Math.max(0, Number(card.speed) || 0)) || "○";
    node.querySelector(".card-image").src = card.image_url;
    node.querySelector(".card-description").textContent = card.description || "No description saved yet.";
    node.querySelector(".edit-card").addEventListener("click", () => openEditor(card));
    frag.appendChild(node);
  }
  els.cards.appendChild(frag);
}

function matchesFilters(card) {
  const haystack = `${card.name || ""} ${card.description || ""}`.toLowerCase();
  if (state.search && !haystack.includes(state.search)) return false;
  if (state.type !== "all" && String(card.type || "").toLowerCase() !== state.type) return false;
  if (Number(card.cost ?? 0) > state.costMax) return false;
  if (Number(card.speed ?? 0) > state.speedMax) return false;
  return true;
}

async function handleFiles(fileList) {
  const files = Array.from(fileList || []).filter((file) => /image\/(png|jpeg|jpg)/i.test(file.type));
  if (!files.length) {
    return;
  }

  const allowedFiles = [];
  const skippedFiles = [];
  for (const file of files) {
    if (file.size > MAX_IMAGE_BYTES) {
      skippedFiles.push(file);
      continue;
    }
    allowedFiles.push(file);
  }

  for (const file of allowedFiles) {
    const draft = await createDraft(file);
    state.drafts.push(draft);
  }

  els.uploadCount.textContent = String(state.drafts.length);
  renderQueue();
  if (skippedFiles.length) {
    showToast(`${allowedFiles.length} queued, ${skippedFiles.length} skipped for size`);
    return;
  }
  showToast(`${allowedFiles.length} file${allowedFiles.length === 1 ? "" : "s"} added to the queue`);
}

async function createDraft(file) {
  const previewUrl = await fileToDataUrl(file);
  const extracted = await scanCard(file, previewUrl);
  return {
    id: crypto.randomUUID(),
    file,
    previewUrl,
    name: extracted.name,
    cost: extracted.cost,
    speed: extracted.speed,
    type: extracted.type,
    description: extracted.description,
    busy: false,
  };
}

function renderQueue() {
  els.queue.replaceChildren();
  els.queueTitle.textContent = state.drafts.length ? `${state.drafts.length} draft${state.drafts.length === 1 ? "" : "s"} waiting` : "No drafts yet";

  if (!state.drafts.length) {
    const empty = document.createElement("div");
    empty.className = "status";
    empty.textContent = "Drop PNGs here and they will appear as editable drafts.";
    els.queue.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const draft of state.drafts) {
    const node = queueTemplate.content.firstElementChild.cloneNode(true);
    const image = node.querySelector(".draft-image");
    const nameInput = node.querySelector(".draft-name-input");
    const costInput = node.querySelector(".draft-cost-input");
    const speedInput = node.querySelector(".draft-speed-input");
    const typeInput = node.querySelector(".draft-type-input");
    const descriptionInput = node.querySelector(".draft-description-input");
    const nameLabel = node.querySelector(".draft-name");
    const meta = node.querySelector(".draft-meta");
    const scanButton = node.querySelector(".draft-scan");
    const saveButton = node.querySelector(".draft-save");

    image.src = draft.previewUrl;
    nameInput.value = draft.name;
    costInput.value = draft.cost;
    speedInput.value = draft.speed;
    typeInput.value = draft.type;
    descriptionInput.value = draft.description;
    nameLabel.textContent = draft.name || "Untitled draft";
    meta.textContent = `${draft.type.toUpperCase()} · $${draft.cost} · ${draft.speed} speed`;

    const sync = () => {
      draft.name = nameInput.value;
      draft.cost = Number(costInput.value || 0);
      draft.speed = Number(speedInput.value || 0);
      draft.type = typeInput.value;
      draft.description = descriptionInput.value;
      nameLabel.textContent = draft.name || "Untitled draft";
      meta.textContent = `${draft.type.toUpperCase()} · $${draft.cost} · ${draft.speed} speed`;
    };

    [nameInput, costInput, speedInput, typeInput, descriptionInput].forEach((input) => input.addEventListener("input", sync));

    scanButton.addEventListener("click", async () => {
      if (draft.busy) return;
      draft.busy = true;
      scanButton.disabled = true;
      scanButton.textContent = "Scanning...";
      try {
        const extracted = await scanCard(draft.file, draft.previewUrl);
        draft.name = extracted.name;
        draft.cost = extracted.cost;
        draft.speed = extracted.speed;
        draft.type = extracted.type;
        draft.description = extracted.description;
        nameInput.value = draft.name;
        costInput.value = draft.cost;
        speedInput.value = draft.speed;
        typeInput.value = draft.type;
        descriptionInput.value = draft.description;
        sync();
        showToast("Draft re-scanned");
      } finally {
        draft.busy = false;
        scanButton.disabled = false;
        scanButton.textContent = "Re-scan";
      }
    });

    saveButton.addEventListener("click", async () => {
      saveButton.disabled = true;
      saveButton.textContent = "Saving...";
      try {
        const payload = {
          name: draft.name,
          cost: Number(draft.cost || 0),
          speed: Number(draft.speed || 0),
          type: draft.type,
          description: draft.description,
          imageDataUrl: draft.previewUrl,
          fileName: draft.file.name,
          mimeType: draft.file.type || "image/png",
          fileSize: draft.file.size,
        };

        const response = await fetch("/api/cards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          throw new Error(await response.text());
        }

        showToast("Card saved");
        state.drafts = state.drafts.filter((item) => item.id !== draft.id);
        els.uploadCount.textContent = String(state.drafts.length);
        renderQueue();
        await loadCards();
      } catch (error) {
        console.error(error);
        showToast("Save failed");
      } finally {
        saveButton.disabled = false;
        saveButton.textContent = "Save card";
      }
    });

    fragment.appendChild(node);
  }

  els.queue.appendChild(fragment);
}

function clearQueue() {
  state.drafts = [];
  els.uploadCount.textContent = "0";
  renderQueue();
  showToast("Queue cleared");
}

async function openEditor(card) {
  state.selectedCard = card;
  els.dialogTitle.textContent = card.name || "Edit card";
  dialogImage.src = card.image_url;
  els.editName.value = card.name || "";
  els.editCost.value = card.cost ?? 0;
  els.editSpeed.value = card.speed ?? 0;
  els.editType.value = card.type || "action";
  els.editDescription.value = card.description || "";
  dialog.showModal();
}

async function saveSelectedCard() {
  if (!state.selectedCard) return;
  const payload = {
    name: els.editName.value.trim(),
    cost: Number(els.editCost.value || 0),
    speed: Number(els.editSpeed.value || 0),
    type: els.editType.value,
    description: els.editDescription.value.trim(),
  };

  try {
    const response = await fetch(`/api/cards/${state.selectedCard.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(await response.text());
    }

    showToast("Card updated");
    dialog.close();
    await loadCards();
  } catch (error) {
    console.error(error);
    showToast("Update failed");
  }
}

async function deleteSelectedCard() {
  if (!state.selectedCard) return;
  if (!confirm(`Delete ${state.selectedCard.name || "this card"}?`)) return;

  try {
    const response = await fetch(`/api/cards/${state.selectedCard.id}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      throw new Error(await response.text());
    }

    showToast("Card deleted");
    dialog.close();
    await loadCards();
  } catch (error) {
    console.error(error);
    showToast("Delete failed");
  }
}

function setStatus(message) {
  els.cardStatus.textContent = message;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(state.statusTimer);
  state.statusTimer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function scanCard(file, dataUrl) {
  if (!window.Tesseract) {
    return blankGuess(file.name);
  }

  const text = await recognizeText(dataUrl);
  const lines = text
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const normalized = lines.join(" ");
  const name = lines[0] || file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
  const cost = matchNumber(normalized.match(/\$\s*(\d+)/)?.[1] ?? normalized.match(/\b(cost|price)\D*(\d+)/i)?.[2], 0);
  const speed = await detectSpeed(dataUrl);
  const type = detectType(normalized);
  const description = extractDescription(lines);

  return {
    name: titleCase(name),
    cost,
    speed,
    type,
    description,
  };
}

async function recognizeText(dataUrl) {
  const result = await Tesseract.recognize(dataUrl, "eng", { logger: () => {} });
  return result.data.text || "";
}

async function detectSpeed(dataUrl) {
  const image = await loadImage(dataUrl);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const cropWidth = Math.max(1, Math.round(image.width * 0.38));
  const cropHeight = Math.max(1, Math.round(image.height * 0.34));
  canvas.width = cropWidth;
  canvas.height = cropHeight;
  ctx.drawImage(image, image.width - cropWidth, image.height - cropHeight, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
  const { data } = ctx.getImageData(0, 0, cropWidth, cropHeight);
  const visited = new Uint8Array(cropWidth * cropHeight);
  const minArea = Math.max(10, Math.floor((cropWidth * cropHeight) / 9000));
  const maxArea = Math.floor((cropWidth * cropHeight) / 4);
  let count = 0;

  const isBright = (index) => data[index] > 215 && data[index + 1] > 215 && data[index + 2] > 215;
  const floodFill = (startX, startY) => {
    const stack = [[startX, startY]];
    let area = 0;
    while (stack.length) {
      const [x, y] = stack.pop();
      if (x < 0 || y < 0 || x >= cropWidth || y >= cropHeight) continue;
      const idx = y * cropWidth + x;
      if (visited[idx]) continue;
      const pixelIndex = idx * 4;
      if (!isBright(pixelIndex)) continue;
      visited[idx] = 1;
      area += 1;
      stack.push([x + 1, y]);
      stack.push([x - 1, y]);
      stack.push([x, y + 1]);
      stack.push([x, y - 1]);
    }
    return area;
  };

  for (let y = 0; y < cropHeight; y += 1) {
    for (let x = 0; x < cropWidth; x += 1) {
      const idx = y * cropWidth + x;
      if (visited[idx]) continue;
      const area = floodFill(x, y);
      if (area >= minArea && area <= maxArea) {
        count += 1;
      }
    }
  }

  return Math.min(count, 8);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function extractDescription(lines) {
  if (lines.length <= 2) return lines.slice(1).join(" ");
  const body = lines.slice(1).filter((line) => !/^(action|creature|field)$/i.test(line));
  return body.join(" ").trim();
}

function detectType(text) {
  const lower = text.toLowerCase();
  for (const type of SUPPORTED_TYPES) {
    if (lower.includes(type)) return type;
  }
  return "action";
}

function blankGuess(fileName) {
  return {
    name: fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "),
    cost: 0,
    speed: 0,
    type: "action",
    description: "",
  };
}

function matchNumber(value, fallback) {
  const parsed = Number.parseInt(String(value || "").replace(/[^0-9]/g, ""), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function titleCase(value) {
  return String(value || "")
    .split(/\s+/)
    .map((word) => word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : word)
    .join(" ")
    .trim();
}
