package io.github.apicotte.fasting;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

/**
 * Updates the app from its own GitHub repository.
 *
 * This is the only code in the app that goes online. It only downloads, only from BASE, and sends nothing about the user.
 * Android itself refuses any APK that is not signed with the same key as the installed app.
 */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {

    // The `releases` branch, filled by tools/publish.mjs: latest.json and the APK files.
    private static final String BASE = "https://raw.githubusercontent.com/apicotte/fasting-tracker/releases/";
    private static final int MAX_APK = 60 * 1024 * 1024;

    private final ExecutorService work = Executors.newSingleThreadExecutor();

    /** Resolves to the contents of latest.json. */
    @PluginMethod
    public void check(PluginCall call) {
        work.execute(() -> {
            try {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                download("latest.json", out, 64 * 1024, null);
                call.resolve(new JSObject(out.toString(StandardCharsets.UTF_8.name())));
            } catch (Exception e) {
                call.reject("Could not check for updates", "OFFLINE", e);
            }
        });
    }

    /** {ok}: false until the user has allowed this app to install updates. */
    @PluginMethod
    public void canInstall(PluginCall call) {
        call.resolve(new JSObject().put("ok", getContext().getPackageManager().canRequestPackageInstalls()));
    }

    /** {file, sha256}: downloads the APK, checks it, then opens Android's own "Update this app?" screen. */
    @PluginMethod
    public void install(PluginCall call) {
        if (getContext().getPackageManager().canRequestPackageInstalls()) {
            fetch(call);
            return;
        }
        // First time only: Android wants the user to allow this app to install updates.
        Uri me = Uri.parse("package:" + getContext().getPackageName());
        startActivityForResult(call, new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, me), "allowed");
    }

    @ActivityCallback
    private void allowed(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (getContext().getPackageManager().canRequestPackageInstalls()) fetch(call);
        else call.reject("Not allowed to install updates", "NOT_ALLOWED");
    }

    private void fetch(PluginCall call) {
        String file = call.getString("file", ""), sha256 = call.getString("sha256", "");
        if (!file.matches("Fasting-\\d+\\.\\d+\\.\\d+\\.apk") || !sha256.matches("[0-9a-f]{64}")) {
            call.reject("Bad update information", "BAD_FILE");
            return;
        }
        work.execute(() -> {
            File dir = new File(getContext().getCacheDir(), "updates");
            File apk = new File(dir, file);
            try {
                clear(dir);
                if (!dir.mkdirs() && !dir.isDirectory()) throw new IOException("No room for the update");
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                try (OutputStream out = new FileOutputStream(apk)) {
                    download(file, out, MAX_APK, digest);
                }
                if (!hex(digest.digest()).equals(sha256) || !isNewerSelf(apk)) {
                    clear(dir);
                    call.reject("The downloaded file is not a valid update", "BAD_FILE");
                    return;
                }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent open = new Intent(Intent.ACTION_VIEW);
                open.setDataAndType(uri, "application/vnd.android.package-archive");
                open.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Activity activity = getActivity();
                activity.runOnUiThread(() -> {
                    try {
                        activity.startActivity(open);
                        call.resolve();
                    } catch (Exception e) {
                        call.reject("Could not open the installer", "FAILED", e);
                    }
                });
            } catch (Exception e) {
                clear(dir);
                call.reject("The download failed", "OFFLINE", e);
            }
        });
    }

    /** True when the file is this same app, in a newer version. */
    private boolean isNewerSelf(File apk) throws PackageManager.NameNotFoundException {
        PackageManager pm = getContext().getPackageManager();
        PackageInfo mine = pm.getPackageInfo(getContext().getPackageName(), 0);
        PackageInfo next = pm.getPackageArchiveInfo(apk.getPath(), 0);
        return next != null && mine.packageName.equals(next.packageName)
            && PackageInfoCompat.getLongVersionCode(next) > PackageInfoCompat.getLongVersionCode(mine);
    }

    private void download(String name, OutputStream out, int max, MessageDigest digest) throws IOException {
        HttpsURLConnection net = (HttpsURLConnection) new URL(BASE + name).openConnection();
        net.setConnectTimeout(10000);
        net.setReadTimeout(20000);
        net.setInstanceFollowRedirects(false);
        net.setUseCaches(false);
        net.setRequestProperty("User-Agent", "fasting-app"); // instead of the default, which names the phone model
        try {
            if (net.getResponseCode() != 200) throw new IOException("HTTP " + net.getResponseCode());
            int total = net.getContentLength(), done = 0, shown = -1, n;
            byte[] buffer = new byte[32 * 1024];
            try (InputStream in = net.getInputStream()) {
                while ((n = in.read(buffer)) > 0) {
                    done += n;
                    if (done > max) throw new IOException("File too big");
                    out.write(buffer, 0, n);
                    if (digest == null) continue;
                    digest.update(buffer, 0, n);
                    int percent = total > 0 ? (int) (100L * done / total) : 0;
                    if (percent != shown) {
                        shown = percent;
                        notifyListeners("progress", new JSObject().put("percent", percent));
                    }
                }
            }
        } finally {
            net.disconnect();
        }
    }

    private static void clear(File dir) {
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
    }

    private static String hex(byte[] bytes) {
        StringBuilder s = new StringBuilder();
        for (byte b : bytes) s.append(String.format("%02x", b));
        return s.toString();
    }

    @Override
    protected void handleOnDestroy() {
        work.shutdown();
    }
}
