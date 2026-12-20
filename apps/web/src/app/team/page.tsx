"use client";

import type { Project, ProjectComment, WorkspaceMemberItem } from "@reviewlens/shared";
import { Link2, MessageSquare, Trash2, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { API_BASE_URL, apiClient, getStoredToken } from "@/lib/api";

export default function TeamPage() {
  const [signedIn, setSignedIn] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState("");
  const [members, setMembers] = useState<WorkspaceMemberItem[]>([]);
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"owner" | "editor" | "viewer">("viewer");
  const [commentBody, setCommentBody] = useState("");
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    let cancelled = false;
    apiClient
      .listProjects()
      .then((list) => {
        if (cancelled) return;
        setSignedIn(true);
        setProjects(list);
        if (list.length > 0) setActiveProjectId(list[0]!.id);
      })
      .catch(() => {
        if (!cancelled) setSignedIn(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!signedIn || !activeProjectId) return;
    let cancelled = false;
    Promise.all([
      apiClient.listMembers(activeProjectId),
      apiClient.listComments(activeProjectId),
    ])
      .then(([m, c]) => {
        if (!cancelled) {
          setMembers(m);
          setComments(c);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn, activeProjectId]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId || !inviteEmail.trim()) return;
    const member = await apiClient.inviteMember(activeProjectId, {
      email: inviteEmail.trim(),
      role: inviteRole,
    });
    setInviteEmail("");
    setMembers((prev) => [...prev.filter((m) => m.id !== member.id), member]);
    setNotice(`Added ${member.email} as ${member.role}.`);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId || !commentBody.trim()) return;
    const created = await apiClient.addComment(activeProjectId, {
      targetType: "section",
      targetId: "general",
      body: commentBody.trim(),
    });
    setCommentBody("");
    setComments((prev) => [created, ...prev]);
  };

  const handleCreateShare = async () => {
    if (!activeProjectId) return;
    const res = await apiClient.enableShareLink(activeProjectId);
    setShareToken(res.shareToken);
    setNotice("Read-only share link enabled.");
  };

  const handleRevokeShare = async () => {
    if (!activeProjectId) return;
    await apiClient.revokeShareLink(activeProjectId);
    setShareToken(null);
    setNotice("Share link revoked.");
  };

  return (
    <AppShell currentStep={2} pageTitle="Team">
      <div className="mx-auto flex max-w-5xl flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Badge variant="primary">Collaboration &amp; Supervisor Mode</Badge>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">Team &amp; Sharing</h1>
            <p className="mt-1 text-sm text-muted">
              Invite supervisors or teammates, leave review comments, and manage read-only share links.
            </p>
          </div>
          {signedIn && projects.length > 0 && (
            <select
              aria-label="Select project"
              value={activeProjectId}
              onChange={(e) => setActiveProjectId(e.target.value)}
              className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          )}
        </div>

        {notice && (
          <div className="rounded-[10px] border border-success/30 bg-success-soft px-4 py-2 text-xs font-medium text-success">
            {notice}
          </div>
        )}

        {!signedIn ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in to collaborate</CardTitle>
              <CardDescription>Projects remain private by default until you invite members or enable a share link.</CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/library" className="inline-flex h-10 items-center rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-foreground">
                Go to Library →
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Members */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                  Workspace Members
                </CardTitle>
                <CardDescription>Owner, Editor, or Viewer (Supervisor review mode)</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleInvite} className="flex flex-wrap gap-2">
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="supervisor@university.edu.in"
                    className="h-9 flex-1 min-w-[180px] rounded-[10px] border border-border bg-surface px-3 text-xs"
                  />
                  <select
                    aria-label="Member role"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)}
                    className="h-9 rounded-[10px] border border-border bg-surface px-2 text-xs"
                  >
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                    <option value="owner">Owner</option>
                  </select>
                  <Button type="submit" size="sm">
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Invite</span>
                  </Button>
                </form>

                <ul className="space-y-2">
                  {members.map((m) => (
                    <li key={m.id} className="flex items-center justify-between rounded-[10px] border border-border p-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-foreground">{m.fullName || m.email}</p>
                        <p className="text-muted">{m.email}</p>
                      </div>
                      <Badge variant={m.role === "owner" ? "primary" : "neutral"}>{m.role}</Badge>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            {/* Share link */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Link2 className="h-4 w-4 text-accent" aria-hidden="true" />
                  Read-Only Share Link
                </CardTitle>
                <CardDescription>Share your comparison matrix safely without exposing private PDFs or emails.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {shareToken ? (
                  <>
                    <div className="rounded-[10px] border border-accent/35 bg-accent-soft p-3 font-mono text-[11px] break-all text-foreground">
                      {API_BASE_URL}/share/{shareToken}
                    </div>
                    <Button variant="danger" size="sm" onClick={() => void handleRevokeShare()}>
                      Revoke link
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="accent" onClick={() => void handleCreateShare()}>
                    Enable read-only share link
                  </Button>
                )}
              </CardContent>
            </Card>

            {/* Comments */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
                  Supervisor &amp; Team Comments
                </CardTitle>
                <CardDescription>Use @mentions to highlight sections needing revision or citation checks.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleAddComment} className="flex gap-2">
                  <input
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Write a review comment (e.g., @asha verify RMSE horizon in Paper 3)…"
                    className="h-9 flex-1 rounded-[10px] border border-border bg-surface px-3 text-sm"
                  />
                  <Button type="submit" size="sm">Post</Button>
                </form>
                <ul className="space-y-2">
                  {comments.length === 0 ? (
                    <li className="text-xs text-muted">No comments yet.</li>
                  ) : (
                    comments.map((c) => (
                      <li key={c.id} className="flex items-start justify-between gap-2 rounded-[10px] border border-border p-3 text-xs">
                        <div>
                          <p className="font-semibold text-foreground">{c.authorName}</p>
                          <p className="mt-0.5 text-muted">{c.body}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label="Delete comment"
                          onClick={async () => {
                            await apiClient.deleteComment(c.id);
                            setComments((prev) => prev.filter((item) => item.id !== c.id));
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                        </Button>
                      </li>
                    ))
                  )}
                </ul>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
