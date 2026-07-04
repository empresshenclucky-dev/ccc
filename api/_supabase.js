const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_BUCKET = process.env.SUPABASE_BUCKET || "card-images";
const DAILY_UPLOAD_LIMIT = Number(process.env.DAILY_UPLOAD_LIMIT || 18);
const MAX_IMAGE_BYTES = Number(process.env.MAX_IMAGE_BYTES || 4_000_000);

function assertConfig() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
}

async function supabaseFetch(path, init = {}) {
  assertConfig();
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    ...init,
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      ...(init.headers || {}),
    },
  });
  return response;
}

async function queryCards() {
  const response = await supabaseFetch(`/rest/v1/cards?select=*&order=created_at.desc`, {
    method: "GET",
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json();
}

async function insertCard(card) {
  const response = await supabaseFetch(`/rest/v1/cards`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(card),
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json();
}

async function updateCard(id, patch) {
  const response = await supabaseFetch(`/rest/v1/cards?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(patch),
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json();
}

async function deleteCard(id) {
  const cardResponse = await supabaseFetch(`/rest/v1/cards?select=image_path&id=eq.${encodeURIComponent(id)}`, {
    method: "GET",
  });
  if (!cardResponse.ok) {
    throw new Error(await cardResponse.text());
  }
  const [card] = await cardResponse.json();

  if (card?.image_path) {
    await supabaseFetch(`/storage/v1/object/${SUPABASE_BUCKET}/${card.image_path}`, {
      method: "DELETE",
    });
  }

  const response = await supabaseFetch(`/rest/v1/cards?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return true;
}

async function deleteStorageObject(objectPath) {
  if (!objectPath) return;
  await supabaseFetch(`/storage/v1/object/${SUPABASE_BUCKET}/${objectPath}`, {
    method: "DELETE",
  });
}

async function uploadImage({ imageDataUrl, fileName, mimeType }) {
  assertConfig();
  const base64 = String(imageDataUrl || "").split(",")[1] || "";
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > MAX_IMAGE_BYTES) {
    const error = new Error(`Image exceeds ${MAX_IMAGE_BYTES} byte upload cap.`);
    error.statusCode = 413;
    throw error;
  }

  const safeName = String(fileName || `card-${Date.now()}.png`).replace(/[^a-z0-9._-]+/gi, "-");
  const objectPath = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}-${safeName}`;
  const response = await supabaseFetch(`/storage/v1/object/${SUPABASE_BUCKET}/${objectPath}`, {
    method: "POST",
    headers: {
      "Content-Type": mimeType || "image/png",
      "x-upsert": "true",
    },
    body: bytes,
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }

  const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${SUPABASE_BUCKET}/${objectPath}`;
  return { objectPath, publicUrl };
}

async function uploadsTodayCount() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const response = await supabaseFetch(`/rest/v1/cards?select=id&created_at=gte.${encodeURIComponent(start.toISOString())}`, {
    method: "GET",
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  const rows = await response.json();
  return rows.length;
}

module.exports = {
  SUPABASE_BUCKET,
  DAILY_UPLOAD_LIMIT,
  MAX_IMAGE_BYTES,
  queryCards,
  insertCard,
  updateCard,
  deleteCard,
  uploadImage,
  deleteStorageObject,
  uploadsTodayCount,
};
