export async function initializeProjectExpenses(client){
 await client.query(`
 CREATE TABLE IF NOT EXISTS expense_projects (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL, currency TEXT NOT NULL, monthly_budget TEXT NOT NULL, annual_budget TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS external_services (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES expense_projects(id),
  config JSONB NOT NULL, archived BOOLEAN NOT NULL DEFAULT false,
  UNIQUE(project_id,id)
 );
 CREATE TABLE IF NOT EXISTS project_exchange_rates (
  project_id INTEGER NOT NULL REFERENCES expense_projects(id),
  month TEXT NOT NULL, source TEXT NOT NULL, target TEXT NOT NULL, rate TEXT NOT NULL,
  notes TEXT NOT NULL, entered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(project_id,month,source,target)
 );
 CREATE TABLE IF NOT EXISTS project_expense_records (
  project_id INTEGER NOT NULL, service_id INTEGER NOT NULL, month TEXT NOT NULL, snapshot JSONB NOT NULL,
  paid BOOLEAN NOT NULL, PRIMARY KEY(project_id,service_id,month),
  FOREIGN KEY(project_id,service_id) REFERENCES external_services(project_id,id)
 );`);
}

