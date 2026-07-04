const { deleteCard, updateCard } = require("../_supabase");

module.exports = async (req, res) => {
  try {
    const id = req.query.id;
    if (!id) {
      res.status(400).json({ error: "Missing card id." });
      return;
    }

    if (req.method === "PATCH") {
      const body = await readJson(req);
      const [card] = await updateCard(id, {
        name: body.name || "Untitled card",
        cost: Number(body.cost || 0),
        speed: Number(body.speed || 0),
        type: body.type || "action",
        description: body.description || "",
      });
      res.status(200).json(card);
      return;
    }

    if (req.method === "DELETE") {
      await deleteCard(id);
      res.status(204).end();
      return;
    }

    res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: error.message || "Unexpected error" });
  }
};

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
