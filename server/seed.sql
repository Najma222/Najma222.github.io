-- Starter content: the six current projects and the owner details already in the
-- repository (src/data/projects.json, content.json). Only facts that exist there;
-- everything else is for the owner to fill in /admin/.
-- Run once with `npm run db:seed` (it only inserts into EMPTY tables).

INSERT INTO projects (slug, title, tagline, description, tech, tier, status, color, repo_url, note, sort_order, published) VALUES
  ('vocaleye', 'VocalEye', 'AI assistant for scene analysis', 'Describes surroundings in real time for visually impaired users. 3rd-year mini project.', JSON_ARRAY('Python', 'Computer Vision'), 'flagship', 'repo-only', 'gold', NULL, NULL, 10, 1),
  ('pantry-chef', 'Pantry Chef', 'AI recipe recommender with offline mode', 'Suggests recipes from the ingredients you already have, works offline.', JSON_ARRAY(), 'flagship', 'repo-only', 'gold', 'https://github.com/Najma222/pantry-chef', NULL, 20, 1),
  ('student-management', 'Student Management System', 'Database-driven records app', 'Web app for managing student records, built for a DBMS course project.', JSON_ARRAY(), 'supporting', 'repo-only', 'cyan', 'https://github.com/Najma222/Student_management', NULL, 30, 1),
  ('alumni-connect', 'Alumni Connect', 'Student–alumni platform for the college site', 'Connects current students with alumni for mentorship and networking.', JSON_ARRAY(), 'flagship', 'in-progress', 'cyan', NULL, 'Private repository', 40, 1),
  ('hyperlocal', 'Hyperlocal Marketplace', 'Local bakers and small businesses, connected', 'A platform linking neighborhood makers with nearby customers.', JSON_ARRAY(), 'supporting', 'in-progress', 'cyan', NULL, 'Repo not pushed yet', 50, 1),
  ('deepfake-detection', 'Deepfake Detection System', 'Final-year major project', 'Detecting deepfakes across audio and image media.', JSON_ARRAY('Deep Learning', 'Computer Vision'), 'flagship', 'planned', 'violet', NULL, NULL, 60, 1);

INSERT INTO site_content (content_key, stage, data) VALUES
  ('profile', 'published', JSON_OBJECT('name', 'Najma Lanka', 'title', 'CS Engineer', 'tagline', 'CS Engineer · Full-Stack · React.js · Computer Vision & Deep Learning', 'nameMeaning', 'Najma means star.')),
  ('profile', 'draft',     JSON_OBJECT('name', 'Najma Lanka', 'title', 'CS Engineer', 'tagline', 'CS Engineer · Full-Stack · React.js · Computer Vision & Deep Learning', 'nameMeaning', 'Najma means star.')),
  ('contact', 'published', JSON_OBJECT('email', 'lankanajma@gmail.com')),
  ('contact', 'draft',     JSON_OBJECT('email', 'lankanajma@gmail.com')),
  ('site', 'published',    JSON_OBJECT('brand', 'Najma Lanka', 'seoTitle', 'Najma Lanka — Portfolio', 'seoDescription', 'Najma Lanka — CS engineer. Full-stack, React.js, computer vision and deep learning. Projects, skills and contact.')),
  ('site', 'draft',        JSON_OBJECT('brand', 'Najma Lanka', 'seoTitle', 'Najma Lanka — Portfolio', 'seoDescription', 'Najma Lanka — CS engineer. Full-stack, React.js, computer vision and deep learning. Projects, skills and contact.'));

INSERT INTO social_links (label, url, sort_order) VALUES
  ('GitHub', 'https://github.com/Najma222', 10),
  ('LinkedIn', 'https://www.linkedin.com/in/najma-lanka-77aa042b9', 20);

INSERT INTO skills (name, category, featured, sort_order) VALUES
  ('Full-Stack', 'Focus', 1, 10), ('React.js', 'Focus', 1, 20),
  ('Computer Vision', 'Focus', 1, 30), ('Deep Learning', 'Focus', 1, 40),
  ('Python', 'Languages & tools', 0, 50);
