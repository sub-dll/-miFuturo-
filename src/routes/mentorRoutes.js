const express = require('express');
const router = express.Router();
const mentorController = require('../controllers/mentorController');
const { protegerRuta } = require('../middlewares/authMiddleware');

router.get('/', mentorController.renderListadoMentores);
router.get('/postular', protegerRuta, mentorController.renderPostularMentor);
router.post('/postular', protegerRuta, mentorController.postularMentor);
router.post('/verificar', protegerRuta, mentorController.verificarCodigoMentor);
router.get('/:id', mentorController.renderPerfilMentor);

module.exports = router;