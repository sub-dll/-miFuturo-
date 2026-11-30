-- Ejecutar sobre la base de datos miFuturo existente.
-- No elimina ni modifica los hilos, usuarios ni contadores actuales.
CREATE TABLE IF NOT EXISTS `Voto_Hilo` (
  `id_hilo` INT NOT NULL,
  `id_usuario` INT NOT NULL,
  `voto` TINYINT NOT NULL,
  `fecha_voto` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_usuario`, `id_hilo`),
  CONSTRAINT `fk_voto_hilo`
    FOREIGN KEY (`id_hilo`) REFERENCES `Hilo` (`id_hilo`) ON DELETE CASCADE,
  CONSTRAINT `fk_voto_usuario`
    FOREIGN KEY (`id_usuario`) REFERENCES `Usuario` (`id_usuario`) ON DELETE CASCADE
) ENGINE=InnoDB;
