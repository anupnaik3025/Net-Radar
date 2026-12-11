package com.netradar.app;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.telephony.CellInfo;
import android.telephony.CellSignalStrength;
import android.telephony.CellSignalStrengthLte;
import android.telephony.CellSignalStrengthNr;
import android.telephony.SignalStrength;
import android.telephony.TelephonyManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.List;
import java.util.Locale;

@CapacitorPlugin(
    name = "NetRadarTelephony",
    permissions = {
        @Permission(strings = { Manifest.permission.READ_PHONE_STATE }, alias = "phone"),
        @Permission(strings = { Manifest.permission.ACCESS_FINE_LOCATION }, alias = "location")
    }
)
public class NetRadarTelephonyPlugin extends Plugin {

    @PluginMethod
    public void getLiveSignal(PluginCall call) {
        if (getPermissionState("phone") != PermissionState.GRANTED
                || getPermissionState("location") != PermissionState.GRANTED) {
            requestAllPermissions(call, "permissionsCallback");
            return;
        }
        resolveSnapshot(call, true);
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        boolean granted = getPermissionState("phone") == PermissionState.GRANTED
                || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_PHONE_STATE)
                        == PackageManager.PERMISSION_GRANTED;
        resolveSnapshot(call, granted);
    }

    private void resolveSnapshot(PluginCall call, boolean permissionGranted) {
        Context context = getContext();
        TelephonyManager tm = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
        ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);

        boolean isWifi = false;
        if (cm != null) {
            Network active = cm.getActiveNetwork();
            if (active != null) {
                NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                    isWifi = true;
                }
            }
        }

        String carrierName = null;
        String mappedOperator = "OTHER";
        String networkType = isWifi ? "WIFI" : "UNKNOWN";
        Integer signalDbm = null;

        if (tm != null) {
            String rawCarrier = tm.getSimOperatorName();
            if (rawCarrier == null || rawCarrier.trim().isEmpty()) {
                rawCarrier = tm.getNetworkOperatorName();
            }
            if (rawCarrier != null && !rawCarrier.trim().isEmpty()) {
                carrierName = rawCarrier.trim();
                mappedOperator = mapOperatorCode(carrierName);
            }

            if (!isWifi && hasReadPhoneState(context)) {
                try {
                    int dataType = tm.getDataNetworkType();
                    networkType = mapNetworkType(dataType);
                } catch (SecurityException ignored) {
                    networkType = "UNKNOWN";
                }
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    SignalStrength ss = tm.getSignalStrength();
                    if (ss != null) {
                        signalDbm = extractPrimarySignalDbm(ss);
                    }
                } catch (SecurityException ignored) {
                    signalDbm = null;
                }
            }
        }

        JSObject out = new JSObject();
        out.put("carrierName", carrierName);
        out.put("mappedOperator", mappedOperator);
        out.put("networkType", networkType);
        out.put("signalDbm", signalDbm);
        out.put("isWifiConnected", isWifi);
        out.put("permissionGranted", permissionGranted);
        call.resolve(out);
    }

    private boolean hasReadPhoneState(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE)
                == PackageManager.PERMISSION_GRANTED;
    }

    private String mapOperatorCode(String carrier) {
        String low = carrier.toLowerCase(Locale.ROOT);
        if (low.contains("jio") || low.contains("reliance")) {
            return "JIO";
        }
        if (low.contains("airtel") || low.contains("bharti")) {
            return "AIRTEL";
        }
        if (low.equals("vi") || low.startsWith("vi ") || low.contains("vodafone") || low.contains("idea")) {
            return "VI";
        }
        if (low.contains("bsnl") || low.contains("cellone")) {
            return "BSNL";
        }
        return "OTHER";
    }

    private String mapNetworkType(int type) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && type == TelephonyManager.NETWORK_TYPE_NR) {
            return "5G";
        }
        if (type == TelephonyManager.NETWORK_TYPE_LTE || type == TelephonyManager.NETWORK_TYPE_IWLAN) {
            return "4G";
        }
        switch (type) {
            case TelephonyManager.NETWORK_TYPE_UMTS:
            case TelephonyManager.NETWORK_TYPE_HSDPA:
            case TelephonyManager.NETWORK_TYPE_HSUPA:
            case TelephonyManager.NETWORK_TYPE_HSPA:
            case TelephonyManager.NETWORK_TYPE_HSPAP:
            case TelephonyManager.NETWORK_TYPE_EVDO_0:
            case TelephonyManager.NETWORK_TYPE_EVDO_A:
            case TelephonyManager.NETWORK_TYPE_EVDO_B:
                return "3G";
            case TelephonyManager.NETWORK_TYPE_GPRS:
            case TelephonyManager.NETWORK_TYPE_EDGE:
            case TelephonyManager.NETWORK_TYPE_CDMA:
            case TelephonyManager.NETWORK_TYPE_1xRTT:
            case TelephonyManager.NETWORK_TYPE_IDEN:
            case TelephonyManager.NETWORK_TYPE_GSM:
                return "2G";
            default:
                return "UNKNOWN";
        }
    }

    private Integer extractPrimarySignalDbm(SignalStrength ss) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return null;
        }
        List<CellSignalStrength> strengths = ss.getCellSignalStrengths();
        if (strengths == null || strengths.isEmpty()) {
            return null;
        }
        Integer fallbackDbm = null;
        for (CellSignalStrength entry : strengths) {
            int dbm = entry.getDbm();
            if (dbm == CellInfo.UNAVAILABLE || dbm < -145 || dbm > -30) {
                continue;
            }
            if (entry instanceof CellSignalStrengthNr || entry instanceof CellSignalStrengthLte) {
                return dbm;
            }
            if (fallbackDbm == null) {
                fallbackDbm = dbm;
            }
        }
        return fallbackDbm;
    }
}
