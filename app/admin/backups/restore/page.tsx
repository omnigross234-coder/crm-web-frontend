"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FaArrowLeft, FaCloudDownloadAlt, FaExclamationTriangle, FaUndo } from "react-icons/fa";
import Layout from "@/components/Layout";
import { api, ApiResponse } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface BackupFile {
  name: string;
  size: number;
  modified: string;
}

function formatBytes(bytes: number) {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

/**
 * There is no self-service restore endpoint in this version of OGClient —
 * restoring a backup is an administrator-assisted, out-of-band action. This
 * page used to imply a working in-app restore existed; it now honestly
 * explains that limitation and helps the admin identify *which* backup they
 * need restored (reusing the same read-only GET /backup/list the main
 * Backups page already calls) instead of presenting a fake action.
 */
export default function RestoreBackupPage() {
  const { canViewBackups, loading: authLoading } = useAuth();
  const router = useRouter();

  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(true);
  const [listError, setListError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !canViewBackups) {
      router.replace("/dashboard");
    }
  }, [authLoading, canViewBackups, router]);

  useEffect(() => {
    if (authLoading || !canViewBackups) return;
    let cancelled = false;
    api
      .get<ApiResponse<BackupFile[]>>("/backup/list")
      .then((res) => {
        if (!cancelled) setBackups(res.data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setListError(err instanceof Error ? err.message : "Could not load the backup list.");
      })
      .finally(() => {
        if (!cancelled) setLoadingBackups(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, canViewBackups]);

  if (authLoading || !canViewBackups) {
    return (
      <Layout>
        <div className="max-w-3xl mx-auto px-4 py-12" role="status" aria-live="polite">
          <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <span className="sr-only">Loading…</span>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-3xl mx-auto px-4 py-12">
        <Link
          href="/admin/backups"
          className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-blue-600 mb-6"
        >
          <FaArrowLeft className="w-3.5 h-3.5" />
          Back to backups
        </Link>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-8">
          <div className="text-center">
            <div className="w-14 h-14 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-5">
              <FaUndo className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900">Request a Restore</h1>
            <p className="text-gray-600 mt-3 max-w-md mx-auto">
              Restoring a backup is not a self-service action in this version of OGClient — it requires
              administrator assistance to avoid accidental data loss. Pick the backup you need below, then
              contact your administrator with its file name.
            </p>
          </div>

          <div className="mt-8 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex items-start gap-3">
            <FaExclamationTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-800">
              Restoring overwrites current data with the contents of the selected backup. Your administrator
              will confirm the details with you before proceeding.
            </p>
          </div>

          <div className="mt-6">
            <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wider mb-3">
              Available Backups
            </h2>

            {loadingBackups ? (
              <div className="py-10 text-center">
                <div className="w-6 h-6 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-sm text-gray-500">Loading backups…</p>
              </div>
            ) : listError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {listError}
              </div>
            ) : backups.length === 0 ? (
              <div className="py-10 text-center">
                <FaCloudDownloadAlt className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                <p className="text-sm text-gray-500">No backups found yet.</p>
              </div>
            ) : (
              <div className="border border-gray-100 rounded-lg divide-y divide-gray-100 overflow-hidden">
                {backups.map((file) => (
                  <label
                    key={file.name}
                    className={`flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors ${
                      selected === file.name ? "bg-blue-50" : "hover:bg-gray-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="restore-backup"
                      value={file.name}
                      checked={selected === file.name}
                      onChange={() => setSelected(file.name)}
                      className="h-4 w-4 text-blue-600 border-gray-300 focus:ring-blue-500"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{file.name}</p>
                      <p className="text-xs text-gray-400">{file.modified}</p>
                    </div>
                    <span className="text-xs text-gray-500 shrink-0">{formatBytes(file.size)}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {selected && (
            <div className="mt-6 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
              <p className="text-sm text-blue-900">
                Tell your administrator you need <strong>{selected}</strong> restored. They will verify the
                request and perform the restore for you.
              </p>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
