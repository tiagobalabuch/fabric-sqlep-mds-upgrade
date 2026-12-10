export async function getRayfinClient(): Promise<never> {
  throw new Error('Performance lab: backend access is disabled. No Fabric or shared-data operations are allowed.');
}
