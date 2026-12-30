-- Aviso de acerto mensal com uma pessoa (ex.: Mãe)
ALTER TABLE `Notification` MODIFY `type` ENUM('DUE', 'CHANGE', 'SETTLEMENT') NOT NULL;
