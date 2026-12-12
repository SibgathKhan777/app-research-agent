import { Link } from "react-router-dom";
import { EmptyState, PageHeader } from "../components/ui";

export default function NotFound() {
  return (
    <>
      <PageHeader title="Page not found" />
      <EmptyState title="There is no page at this address" action={<Link to="/" className="text-accent hover:underline">Go to the overview</Link>}>
        The link may be out of date.
      </EmptyState>
    </>
  );
}
