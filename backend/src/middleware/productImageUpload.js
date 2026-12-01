const multer = require('multer');

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 10, fields: 2 },
  fileFilter: (req, file, callback) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return callback(new Error('Only JPEG, PNG, and WebP images are accepted'));
    }
    callback(null, true);
  },
}).array('images', 10);

module.exports = (req, res, next) => parser(req, res, (error) => {
  if (error) error.statusCode = 400;
  next(error);
});
