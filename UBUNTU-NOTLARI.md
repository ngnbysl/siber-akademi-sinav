# Ubuntu sunucu notları

Sınav sisteminden bağımsız, sunucunun kendisiyle ilgili sık kullanılan komutlar. Örneklerdeki kart adını (`ens33`), IP adreslerini ve ağ geçidini kendi ağınıza göre değiştirin.

## Ağ ayarları

Ağ kartının adını ve IP'sini görmek:

```bash
ip -br a
ip route | grep default        # ağ geçidi
```

Sabit IP ve DNS (kart adını, IP'yi, ağ geçidini ve DNS'i kendi ağınıza göre değiştirin):

```bash
sudo tee /etc/netplan/50-cloud-init.yaml > /dev/null <<'EOF'
network:
  version: 2
  ethernets:
    ens33:
      dhcp4: false
      addresses: [192.168.85.155/24]
      routes:
        - to: default
          via: 192.168.85.1
      nameservers:
        addresses: [192.168.85.1, 1.1.1.1]
EOF
sudo chmod 600 /etc/netplan/*.yaml
sudo netplan try
```

`netplan try` ayarı dener; 120 saniye içinde Enter'a basmazsanız eskisine döner. SSH bağlantınız koparsa bekleyin, kendiliğinden geri gelir.

IP'yi DHCP'den alıp yalnızca DNS'i elle vermek için `ethernets` altını şöyle yazın:

```yaml
    ens33:
      dhcp4: true
      dhcp4-overrides:
        use-dns: false
      nameservers:
        addresses: [1.1.1.1, 8.8.8.8]
```

DHCP adresini yenilemek:

```bash
sudo networkctl renew ens33
```

Kart kapalıysa (DOWN):

```bash
sudo ip link set ens33 up && sudo networkctl up ens33
```

DNS'i kontrol etmek:

```bash
resolvectl status ens33
ping -c 2 google.com
```

## Konsol / grafik arayüz

```bash
sudo systemctl set-default multi-user.target    # açılışta konsol (sınav sunucusu için önerilen)
sudo systemctl set-default graphical.target     # açılışta grafik arayüz
sudo systemctl isolate graphical.target         # şimdi grafik arayüze geç
sudo systemctl isolate multi-user.target        # şimdi konsola dön
```
