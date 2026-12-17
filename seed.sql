INSERT INTO users(id,name,email,password_hash) VALUES(1,'Riya Chen','rc@example.com','$2b$10$nNvg.VJQ2lRnzL1m5P/oc.W0iQ6T4ad3vAlPyaCRUn0Ri5mXdPgAG'),(2,'Jamie Lee','jl@example.com','$2b$10$nNvg.VJQ2lRnzL1m5P/oc.W0iQ6T4ad3vAlPyaCRUn0Ri5mXdPgAG');
INSERT INTO boards(id,name,owner_id) VALUES(1,'Little things, lovely days',1);
INSERT INTO board_members(board_id,user_id,role) VALUES(1,1,'owner'),(1,2,'member');
INSERT INTO columns(id,board_id,name,position) VALUES(1,1,'To do',0),(2,1,'In progress',1),(3,1,'Done',2);
INSERT INTO tasks(board_id,column_id,title,priority,due_date,assignee_id,created_by,position) VALUES
(1,1,'Pick a picnic spot','high',date('now','+4 days'),1,1,0),
(1,1,'Send the invites','medium',date('now','+5 days'),2,1,1),
(1,1,'Make a playlist','low',date('now','+7 days'),1,1,2),
(1,2,'Gather picnic blankets','medium',date('now','+3 days'),2,1,0),
(1,2,'Bake lemon cookies','high',date('now','+2 days'),1,1,1),
(1,2,'Pick up fresh flowers','low',date('now','+6 days'),2,1,2),
(1,3,'Choose a Saturday','low',date('now','+1 days'),1,1,0),
(1,3,'Make a shared checklist','medium',date('now','+1 days'),2,1,1);
