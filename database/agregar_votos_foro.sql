-- Ejecutar sobre una base de datos miFuturo existente.
-- Los votos de hilos continúan almacenándose en Voto_Hilo.
CREATE TABLE IF NOT EXISTS `Voto_Foro` (
  `id_voto` INT AUTO_INCREMENT PRIMARY KEY,
  `id_usuario` INT NOT NULL,
  `tipo_objetivo` ENUM('hilo', 'comentario') NOT NULL,
  `id_objetivo` INT NOT NULL,
  `tipo_voto` ENUM('like', 'dislike') NOT NULL,
  UNIQUE KEY `uq_voto_foro_usuario_objetivo` (`id_usuario`, `tipo_objetivo`, `id_objetivo`),
  KEY `idx_voto_foro_objetivo` (`tipo_objetivo`, `id_objetivo`),
  CONSTRAINT `fk_voto_foro_usuario`
    FOREIGN KEY (`id_usuario`) REFERENCES `Usuario`(`id_usuario`) ON DELETE CASCADE
) ENGINE=InnoDB;
