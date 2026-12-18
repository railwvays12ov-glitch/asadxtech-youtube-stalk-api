const { channel } = require('../lib/youtube');
const { checkKey, send } = require('../lib/http');

// GET /api/channel?username=<@handle or channel URL or channel ID>
module.exports = async (req, res) => {
  if (!checkKey(req, res)) return;
  send(res, await channel(req.query.username || req.query.handle || req.query.url || ''), 600);
};
