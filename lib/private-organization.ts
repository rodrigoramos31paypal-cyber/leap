import 'server-only';
// Operational rollback keeps additive tables and occurrence-aware availability intact.
// Set false and restart to hide the new organization UI without deleting personal data.
export function privateOrganizationEnabled(){return process.env.LEAP_PRIVATE_ORGANIZATION_ENABLED!=='false';}
