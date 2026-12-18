// GET /api/health -> API zinda hai ya nahi (key nahi chahiye)
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(200).json({
    ok: true,
    developer: 'Asad Rajar',
    service: 'youtube-stalk-api',
    endpoints: ['/api/channel?username=', '/api/videos?username='],
    apiKeySet: !!String(process.env.API_KEY || '').trim(),
  });
};
