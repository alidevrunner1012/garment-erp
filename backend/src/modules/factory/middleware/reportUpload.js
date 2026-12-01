const multer = require('multer');

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 },
  fileFilter: (req, file, callback) => {
    if (file.mimetype !== 'application/pdf') return callback(new Error('Only PDF lab reports are accepted'));
    callback(null, true);
  },
}).single('file');

module.exports = (req, res, next) => parser(req, res, (error) => {
  if (error) {
    error.statusCode = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    next(error);
    return;
  }
  next();
});
