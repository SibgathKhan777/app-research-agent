using System.Net;
using System.Text.RegularExpressions;

namespace ResearchGateway.Api.Jobs;

/// <summary>
/// Input checks done before a job is queued, so obvious mistakes fail at once instead of in the worker.
/// The domain rules port normalize_domain from backend/security.py. The engine still re-validates and
/// resolves the host (refusing private addresses), so this is a first filter, not the SSRF guard.
/// </summary>
public static partial class JobInputs
{
    private static readonly string[] BlockedSuffixes =
        [".local", ".localhost", ".internal", ".lan", ".home", ".corp", ".intranet", ".arpa"];

    [GeneratedRegex(@"^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$")]
    private static partial Regex HostRegex();

    [GeneratedRegex(@"^[a-z][a-z0-9+.-]*://")]
    private static partial Regex SchemeRegex();

    [GeneratedRegex(@"^[a-z0-9._~/-]{1,200}$")]
    private static partial Regex PathRegex();

    public static bool TryNormalizeName(string? raw, out string name, out string error)
    {
        name = (raw ?? "").Trim();
        error = "";
        if (name.Length is 0 or > 200)
            error = "name must be 1 to 200 characters";
        else if (!name.Any(char.IsLetterOrDigit))
            error = "name must contain letters or digits";
        return error.Length == 0;
    }

    /// <summary>"https://www.Linear.app/docs" -> "linear.app/docs".</summary>
    public static bool TryNormalizeDomain(string? raw, out string domain, out string error)
    {
        domain = "";
        error = "";
        var d = SchemeRegex().Replace((raw ?? "").Trim().ToLowerInvariant(), "");
        d = d.Split('?')[0].Split('#')[0].TrimEnd('/');
        var slash = d.IndexOf('/');
        var host = slash < 0 ? d : d[..slash];
        var path = slash < 0 ? "" : d[(slash + 1)..];

        if (host.Contains('@') || host.Contains(':'))
            error = "domain must be a bare hostname (no credentials or port)";
        else
        {
            if (host.StartsWith("www.", StringComparison.Ordinal))
                host = host[4..];
            if (IPAddress.TryParse(host, out _))
                error = "domain must be a hostname, not an IP address";
            else if (host == "localhost" || BlockedSuffixes.Any(host.EndsWith) || !HostRegex().IsMatch(host))
                error = "domain must be a public hostname such as linear.app";
            else if (path.Length > 0 && !PathRegex().IsMatch(path))
                error = "domain path has characters that are not allowed";
        }
        if (error.Length > 0)
            return false;
        domain = path.Length > 0 ? $"{host}/{path}" : host;
        return true;
    }
}
