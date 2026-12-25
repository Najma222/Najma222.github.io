-- Seed: the six current projects from src/data/projects.json (published, in order).
-- Run AFTER schema.sql, in the Supabase SQL editor. Safe to re-run (upserts by slug).
insert into public.projects
  (slug, title, tagline, description, category, tech, tier, status, color, repo_url, demo_url, image_url, note, sort_order, published)
values
  ('vocaleye', 'VocalEye', 'AI assistant for scene analysis', 'Describes surroundings in real time for visually impaired users. 3rd-year mini project.', null, array['Python', 'Computer Vision']::text[], 'flagship', 'repo-only', 'gold', null, null, null, null, 10, true),
  ('pantry-chef', 'Pantry Chef', 'AI recipe recommender with offline mode', 'Suggests recipes from the ingredients you already have, works offline.', null, '{}'::text[], 'flagship', 'repo-only', 'gold', 'https://github.com/Najma222/pantry-chef', null, null, null, 20, true),
  ('student-management', 'Student Management System', 'Database-driven records app', 'Web app for managing student records, built for a DBMS course project.', null, '{}'::text[], 'supporting', 'repo-only', 'cyan', 'https://github.com/Najma222/Student_management', null, null, null, 30, true),
  ('alumni-connect', 'Alumni Connect', 'Student–alumni platform for the college site', 'Connects current students with alumni for mentorship and networking.', null, '{}'::text[], 'flagship', 'in-progress', 'cyan', null, null, null, 'Private repository', 40, true),
  ('hyperlocal', 'Hyperlocal Marketplace', 'Local bakers and small businesses, connected', 'A platform linking neighborhood makers with nearby customers.', null, '{}'::text[], 'supporting', 'in-progress', 'cyan', null, null, null, 'Repo not pushed yet', 50, true),
  ('deepfake-detection', 'Deepfake Detection System', 'Final-year major project', 'Detecting deepfakes across audio and image media.', null, array['Deep Learning', 'Computer Vision']::text[], 'flagship', 'planned', 'violet', null, null, null, null, 60, true)
on conflict (slug) do update set
  title = excluded.title, tagline = excluded.tagline, description = excluded.description,
  tech = excluded.tech, tier = excluded.tier, status = excluded.status, color = excluded.color,
  repo_url = excluded.repo_url, demo_url = excluded.demo_url, note = excluded.note,
  sort_order = excluded.sort_order;
