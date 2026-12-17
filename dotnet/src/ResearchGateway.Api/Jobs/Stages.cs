namespace ResearchGateway.Api.Jobs;

/// <summary>
/// The stages a live run reports, in the order the engine runs them. Mirrors STAGES in backend/events.py
/// (also served by the engine at GET /pipeline/stages); keep the two in step.
/// </summary>
public static class Stages
{
    public static readonly (string Key, string Label)[] All =
    [
        ("input", "Input"),
        ("discovery", "Application discovery"),
        ("docs_search", "Documentation search"),
        ("auth_research", "Authentication research"),
        ("access_research", "API access research"),
        ("mcp_discovery", "MCP discovery"),
        ("extraction", "Evidence extraction"),
        ("mcp_registry", "MCP registry check"),
        ("grounding", "Grounding verification"),
        ("consistency", "Consistency verification"),
        ("repair", "Repair of flagged fields"),
        ("second_model", "Second-model cross-check"),
        ("scoring", "Confidence scoring"),
        ("store", "Final result"),
    ];

    private static readonly Dictionary<string, string> Labels = All.ToDictionary(s => s.Key, s => s.Label);

    public static string Label(string key) => Labels.GetValueOrDefault(key, key);
    public static bool IsKnown(string key) => Labels.ContainsKey(key);
    public static bool IsFinishedStatus(string status) => status is "completed" or "skipped" or "failed";

    /// <summary>Finished stages as a share of all stages, capped at 99: only a done run is 100%.</summary>
    public static int Percent(int finishedStages) => Math.Min(99, finishedStages * 100 / All.Length);
}
