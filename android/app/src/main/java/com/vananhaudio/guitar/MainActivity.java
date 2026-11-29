package com.vananhaudio.guitar;

import android.content.Intent;
import android.os.Bundle;

import androidx.appcompat.app.AppCompatDelegate;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // App chỉ có giao diện sáng, kể cả hộp thoại AppCompat — không theo chế độ tối của máy
        AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_NO);
        // Mở lại từ "Ứng dụng gần đây" hoặc hệ thống dựng lại màn: Android phát lại intent cũ → không mở lại link đã xem
        Intent intent = getIntent();
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction())
                && (savedInstanceState != null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0)) {
            setIntent(new Intent(Intent.ACTION_MAIN));
        }
        registerPlugin(IAPPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
