INSERT INTO users(id,name,email,password_hash) VALUES(1,'Riya Chen','rc@example.com','$2b$10$nNvg.VJQ2lRnzL1m5P/oc.W0iQ6T4ad3vAlPyaCRUn0Ri5mXdPgAG'),(2,'Jamie Lee','jl@example.com','$2b$10$nNvg.VJQ2lRnzL1m5P/oc.W0iQ6T4ad3vAlPyaCRUn0Ri5mXdPgAG');
INSERT INTO boards(id,name,owner_id) VALUES(1,'Little things, lovely days',1);
INSERT INTO board_members(board_id,user_id,role) VALUES(1,1,'owner'),(1,2,'member');
INSERT INTO columns(id,board_id,name,position) VALUES(1,1,'To do',0),(2,1,'In progress',1),(3,1,'Done',2);
INSERT INTO tasks(board_id,column_id,title,priority,due_date,assignee_id,created_by,position) VALUES
(1,1,'Pick a picnic spot','high',(CURRENT_DATE+4)::text,1,1,0),
(1,1,'Send the invites','medium',(CURRENT_DATE+5)::text,2,1,1),
(1,1,'Make a playlist','low',(CURRENT_DATE+7)::text,1,1,2),
(1,2,'Gather picnic blankets','medium',(CURRENT_DATE+3)::text,2,1,0),
(1,2,'Bake lemon cookies','high',(CURRENT_DATE+2)::text,1,1,1),
(1,2,'Pick up fresh flowers','low',(CURRENT_DATE+6)::text,2,1,2),
(1,3,'Choose a Saturday','low',(CURRENT_DATE+1)::text,1,1,0),
(1,3,'Make a shared checklist','medium',(CURRENT_DATE+1)::text,2,1,1);
SELECT setval(pg_get_serial_sequence(t,'id'),100) FROM unnest(ARRAY['users','boards','columns']) t;
UPDATE tasks SET description='Find a sunny place by the water for Saturday.' WHERE title='Pick a picnic spot';
UPDATE tasks SET description='A short note to everyone who should come.' WHERE title='Send the invites';
UPDATE tasks SET description='Add a few songs for the walk there.' WHERE title='Make a playlist';
UPDATE tasks SET description='Check the closet before buying anything new.' WHERE title='Gather picnic blankets';
UPDATE tasks SET description='Use the recipe with extra zest.' WHERE title='Bake lemon cookies';
UPDATE tasks SET description='Something bright for the kitchen table.' WHERE title='Pick up fresh flowers';
UPDATE tasks SET description='The 6th works for everyone.' WHERE title='Choose a Saturday';
UPDATE tasks SET description='A list so nobody forgets the good snacks.' WHERE title='Make a shared checklist';
