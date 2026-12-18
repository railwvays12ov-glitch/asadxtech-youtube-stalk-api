const { videos } = require('../lib/youtube');
const { checkKey, send } = require('../lib/http');

// GET /api/videos?username=<@handle or channel URL or channel ID>
module.exports = async (req, res) => {
  if (!checkKey(req, res)) return;
  send(
    res,
    await videos(req.query.username || req.query.handle || req.query.url || '', req.query.limit),
    300
  );
};
