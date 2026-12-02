package com.vananhaudio.guitar.deeplink;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.widget.Toast;

import com.vananhaudio.guitar.MainActivity;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.Scanner;
import java.util.Set;

/**
 * CỔNG DEEP LINKING DÙNG CHUNG của TVA Guitar — không giao diện, không biết gì về từng tính năng.
 * Nhận link https mà hệ điều hành đưa cho app, phân loại theo bộ luật chung rồi chuyển đi ĐÚNG MỘT nơi:
 *   đích app hỗ trợ          → MainActivity (phần web mở màn tương ứng)
 *   không mở được / nhúng    → trình duyệt, gọi ĐÍCH DANH gói trình duyệt nên không thể quay lại cổng (không lặp)
 *   không tin cậy, mở lại cũ → mở app như bấm biểu tượng, bỏ link
 * Không bao giờ để người dùng ở màn trống; không bao giờ mở địa chỉ ngoài tên miền chính thức.
 */
public class LinkGateActivity extends Activity {
    private static final String TAG = "LinkGate";
    /** Địa chỉ trung tính chỉ để hỏi hệ điều hành "app nào là trình duyệt"; không bao giờ được mở. */
    private static final String BROWSER_PROBE = "https://www.example.com/";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            route(getIntent(), savedInstanceState != null);
        } catch (RuntimeException e) {
            Log.w(TAG, "Không xử lý được link", e);
            openApp(null);
        }
        finish(); // Theme.NoDisplay bắt buộc finish() ngay trong onCreate
    }

    private void route(Intent intent, boolean restored) {
        Uri data = intent == null ? null : intent.getData();
        // Hệ thống phát lại intent cũ (ứng dụng gần đây, dựng lại màn) → không mở lại link đã xem
        if (data == null || restored || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) {
            openApp(null);
            return;
        }
        LinkClassifier classifier = loadClassifier();
        if (classifier == null) {
            openApp(data); // thiếu bộ luật: để phần web phân loại (như trước khi có cổng) — không tự đẩy đi đâu
            return;
        }
        LinkClassifier.Result result = classifier.classify(data.toString());
        switch (result.verdict) {
            case OPEN:
                openApp(data);
                return;
            case EMBED:
            case INVALID:
            case UNSUPPORTED:
                if (!openInBrowser(Uri.parse(result.webUrl))) {
                    Toast.makeText(this, "Không tìm thấy trình duyệt để mở liên kết này.", Toast.LENGTH_LONG).show();
                    openApp(null);
                }
                return;
            default:
                openApp(null);
        }
    }

    /** Chỉ chuyển địa chỉ (không chuyển extras/cờ của bên gửi). link == null → mở như bấm biểu tượng app. */
    private void openApp(Uri link) {
        Intent next = new Intent(this, MainActivity.class);
        if (link == null) next.setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        else next.setAction(Intent.ACTION_VIEW).setData(link);
        next.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(next);
    }

    private boolean openInBrowser(Uri url) {
        for (String browser : browserPackages()) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, url)
                        .addCategory(Intent.CATEGORY_BROWSABLE)
                        .setPackage(browser)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return true;
            } catch (RuntimeException e) { // ActivityNotFound / Security → thử trình duyệt tiếp theo
                Log.w(TAG, "Trình duyệt không mở được: " + browser, e);
            }
        }
        return false;
    }

    /** Trình duyệt mặc định đứng đầu; loại hộp chọn của hệ thống ("android") và chính app này. */
    private Set<String> browserPackages() {
        PackageManager pm = getPackageManager();
        Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse(BROWSER_PROBE)).addCategory(Intent.CATEGORY_BROWSABLE);
        Set<String> found = new LinkedHashSet<>();
        ResolveInfo preferred = pm.resolveActivity(probe, PackageManager.MATCH_DEFAULT_ONLY);
        if (preferred != null && preferred.activityInfo != null) found.add(preferred.activityInfo.packageName);
        for (ResolveInfo info : pm.queryIntentActivities(probe, PackageManager.MATCH_ALL)) {
            if (info.activityInfo != null) found.add(info.activityInfo.packageName);
        }
        found.remove("android");
        found.remove(getPackageName());
        return found;
    }

    private LinkClassifier loadClassifier() {
        try (InputStream in = getAssets().open(LinkClassifier.RULES_FILE);
             Scanner scanner = new Scanner(in, StandardCharsets.UTF_8.name())) {
            return new LinkClassifier(scanner.useDelimiter("\\A").next());
        } catch (IOException | org.json.JSONException | RuntimeException e) {
            Log.e(TAG, "Không đọc được bộ luật Deep Linking", e);
            return null;
        }
    }
}
