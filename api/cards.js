const { DAILY_UPLOAD_LIMIT, deleteStorageObject, insertCard, queryCards, uploadImage, uploadsTodayCount } = require("./_supabase");

module.exports = async (req, res) => {
  try {
    if (req.method === "GET") {
      const cards = await queryCards();
      res.status(200).json(cards);
      return;
    }

    if (req.method === "POST") {
      const todayCount = await uploadsTodayCount();
      if (todayCount >= DAILY_UPLOAD_LIMIT) {
        res.status(429).json({ error: "Daily upload limit reached." });
        return;
      }

      const body = await readJson(req);
      validatePayload(body);
      const upload = await uploadImage(body);
      try {
        const [card] = await insertCard({
          name: body.name || "Untitled card",
          cost: Number(body.cost || 0),
          speed: Number(body.speed || 0),
          type: body.type || "action",
          description: body.description || "",
          image_url: upload.publicUrl,
          image_path: upload.objectPath,
        });
        res.status(200).json(card);
      } catch (error) {
        await deleteStorageObject(upload.objectPath);
        throw error;
      }
      return;
    }

    res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: error.message || "Unexpected error" });
  }
};

function validatePayload(body) {
  if (!body || typeof body !== "object") {
    throw new Error("Missing request body.");
  }
  if (!body.imageDataUrl) {
    throw new Error("Missing image data.");
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(raw || "{}"));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}
