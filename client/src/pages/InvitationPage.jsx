import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { CheckCircle2, Mail, XCircle } from "lucide-react";
import Button from "../components/ui/Button";
import { FullScreenSpinner } from "../components/ui/Spinner";
import { useAuth } from "../context/useAuth";
import { invitationApi } from "../lib/api";
import { neonEnabled } from "../lib/neonAuth";

export default function InvitationPage() {
  const { token } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [invitation, setInvitation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    invitationApi
      .get(token)
      .then(setInvitation)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    if (authLoading || user || loading || error || invitation?.status !== "pending") return;
    const returnPath = `${location.pathname}${location.search}`;
    if (neonEnabled) {
      navigate(`/auth/sign-in?redirectTo=${encodeURIComponent(returnPath)}`, { replace: true });
    } else {
      navigate("/login", {
        replace: true,
        state: { from: { pathname: location.pathname, search: location.search } },
      });
    }
  }, [authLoading, error, invitation?.status, loading, location.pathname, location.search, navigate, user]);

  async function accept() {
    setAccepting(true);
    try {
      const result = await invitationApi.accept(token);
      toast.success("You joined the whiteboard");
      navigate(`/board/${result.board.id}`, { replace: true });
    } catch (err) {
      toast.error(err.message);
      setAccepting(false);
    }
  }

  const needsAuthRedirect = !user && !error && invitation?.status === "pending";
  if (authLoading || loading || needsAuthRedirect) return <FullScreenSpinner label="Loading invitation..." />;

  if (error || !invitation) {
    return (
      <div className="grid min-h-screen place-items-center bg-bg p-6">
        <div className="card w-full max-w-md rounded-3xl p-8 text-center">
          <XCircle className="mx-auto h-10 w-10 text-danger" />
          <h1 className="mt-4 font-display text-2xl font-bold text-ink">Invitation unavailable</h1>
          <p className="mt-2 text-sm text-muted">{error || "This invitation could not be found."}</p>
          <Button as={Link} to="/dashboard" className="mt-6">
            Go to dashboard
          </Button>
        </div>
      </div>
    );
  }

  const expired = invitation.status === "expired";
  const used = invitation.status !== "pending";
  return (
    <div className="grid min-h-screen place-items-center bg-bg p-6">
      <div className="card w-full max-w-md rounded-3xl p-8 text-center">
        {expired ? (
          <XCircle className="mx-auto h-10 w-10 text-danger" />
        ) : used ? (
          <CheckCircle2 className="mx-auto h-10 w-10 text-brand-600" />
        ) : (
          <Mail className="mx-auto h-10 w-10 text-brand-600" />
        )}
        <h1 className="mt-4 font-display text-2xl font-bold text-ink">
          {expired ? "Invitation expired" : used ? "Invitation already used" : "You’re invited"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          <strong className="text-ink">{invitation.inviter_name}</strong> invited you to collaborate on{" "}
          <strong className="text-ink">{invitation.board_title}</strong> as an{" "}
          <strong className="capitalize text-ink">{invitation.role}</strong>.
        </p>
        {user && <p className="mt-3 text-xs text-faint">Signed in as {user.email}</p>}
        {used ? (
          <Button as={Link} to="/dashboard" className="mt-6">
            Go to dashboard
          </Button>
        ) : (
          <Button onClick={accept} loading={accepting} className="mt-6 w-full">
            Accept invitation
          </Button>
        )}
      </div>
    </div>
  );
}
