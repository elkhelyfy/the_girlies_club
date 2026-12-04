-- The app is in English: translate the three starter rewards, unless the team already renamed them.
UPDATE "fidelity_rewards" SET "title" = 'Coffee & homemade pastry', "description" = 'A latte and a fresh pastry at your next workshop.', "badge" = '☕ Coffee break'
  WHERE "id" = 1 AND "title" = 'Pause Café & Pâtisserie Maison';
UPDATE "fidelity_rewards" SET "title" = 'Take-home craft kit', "description" = 'A mini kit of yarn or acrylic paints to keep making at home.', "badge" = '🧶 DIY kit'
  WHERE "id" = 2 AND "title" = 'Kit Créatif Atelier à Emporter';
UPDATE "fidelity_rewards" SET "title" = 'A free workshop', "description" = 'One free seat at the workshop of your choice, for you or a friend.', "badge" = '✨ Free workshop'
  WHERE "id" = 3 AND "title" = 'Atelier Découverte 100% Offert';
