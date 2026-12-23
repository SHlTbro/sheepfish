SELECT 'CREATE DATABASE sheepfish_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'sheepfish_test')\gexec
